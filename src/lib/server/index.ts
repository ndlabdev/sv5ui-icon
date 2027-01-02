import type { sequence } from '@sveltejs/kit/hooks'
import type { IconifyIcon, IconifyJSON } from '@iconify/types'
import { DEV } from 'esm-env'
import { getIconData } from '@iconify/utils/lib/icon-set/get-icon'
import { getIcons } from '@iconify/utils/lib/icon-set/get-icons'
import config from 'virtual:sv5ui-icon/config'
import { collections } from 'virtual:sv5ui-icon/server-collections'
import { CSS_ATTR, NAME_PART, PART_RE, STYLE_ATTR, SVG_ATTR, splitName } from '../core/shared.js'
import { escapeAttr, iconCSS, svgParts, wrapLayer } from '../core/render.js'
import { state } from '../state.js'
import { allowStyleInMeta, allowStylesInHeaders } from './csp.js'

/** SvelteKit 3 moved this type to another module, so it is read from a function both versions have. */
type Handle = Parameters<typeof sequence>[number]

export interface Sv5uiIconHandleOptions {
    /** Collections to load when the server starts, so the first request does not pay for it. */
    preload?: string[]
    /** Max icon names accepted by one endpoint request. @default 200 */
    maxIconsPerRequest?: number
}

const CACHE_CONTROL = 'public, max-age=604800, stale-while-revalidate=86400'
const warned = new Set<string>()

// ---------- data ----------

const collectionCache = new Map<string, Promise<IconifyJSON | null>>()

/** A whole collection from the server bundle, loaded once (lazy chunk or remote JSON). */
export function getCollection(prefix: string): Promise<IconifyJSON | null> {
    if (!Object.hasOwn(collections, prefix)) return Promise.resolve(null)
    let p = collectionCache.get(prefix)
    if (!p) {
        p = collections[prefix]().catch((e: unknown) => {
            collectionCache.delete(prefix)
            console.error(`[sv5ui-icon] could not load collection "${prefix}"`, e)
            return null
        })
        collectionCache.set(prefix, p)
    }
    return p
}

const apiCache = new Map<string, IconifyIcon | null>()

function serverMayUseApi(): boolean {
    return config.fallbackToApi === true || config.fallbackToApi === 'server-only'
}

async function fetchFromApi(
    prefix: string,
    names: string[],
    timeout: number
): Promise<IconifyJSON | null> {
    const base = config.iconifyApiEndpoint.replace(/\/$/, '')
    const url = new URL(`${base}/${prefix}.json`)
    url.searchParams.set('icons', names.join(','))
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(timeout) })
        if (!res.ok) return null
        const data = (await res.json()) as IconifyJSON
        return data?.prefix === prefix && data.icons ? data : null
    } catch {
        if (DEV)
            console.warn(`[sv5ui-icon] Iconify API did not answer for ${prefix}:${names.join(',')}`)
        return null
    }
}

/** Icon data for names of one collection: server bundle first, then the Iconify API if allowed. */
export async function resolveIcons(
    prefix: string,
    names: string[],
    timeout = config.fetchTimeout
): Promise<Map<string, IconifyIcon>> {
    const found = new Map<string, IconifyIcon>()
    const collection = await getCollection(prefix)
    const missing: string[] = []
    for (const name of names) {
        const data = collection && getIconData(collection, name)
        if (data) found.set(name, data)
        else {
            const cached = apiCache.get(`${prefix}:${name}`)
            if (cached) found.set(name, cached)
            else if (cached === undefined) missing.push(name)
        }
    }
    if (!collection && DEV && !warned.has(prefix)) {
        warned.add(prefix)
        console.warn(
            `[sv5ui-icon] Collection "${prefix}" is not installed. Install @iconify-json/${prefix} so its icons are served locally.`
        )
    }
    if (missing.length && serverMayUseApi()) {
        const data = await fetchFromApi(prefix, missing, timeout)
        for (const name of missing) {
            const icon = data ? getIconData(data, name) : null
            if (apiCache.size > 1000) apiCache.clear()
            // Only cache a definite answer; a failed request is retried next time.
            if (data) apiCache.set(`${prefix}:${name}`, icon)
            if (icon) found.set(name, icon)
        }
    }
    return found
}

async function resolveMany(fulls: Iterable<string>): Promise<Map<string, IconifyIcon>> {
    const byPrefix = new Map<string, string[]>()
    for (const full of fulls) {
        const parts = splitName(full)
        if (!parts) continue
        let list = byPrefix.get(parts[0])
        if (!list) byPrefix.set(parts[0], (list = []))
        list.push(parts[1])
    }
    const out = new Map<string, IconifyIcon>()
    await Promise.all(
        [...byPrefix].map(async ([prefix, names]) => {
            for (const [name, icon] of await resolveIcons(prefix, names))
                out.set(`${prefix}:${name}`, icon)
        })
    )
    return out
}

// ---------- HTML ----------

const CSS_RE = new RegExp(`\\s${CSS_ATTR}="(${NAME_PART}:${NAME_PART})"`, 'g')
// Attributes of one tag. A quoted value may hold `>`, e.g. `class="[&>path]:stroke-1"`.
const ATTRS = '(?:[^>"]|"[^"]*")*?'
const SVG_RE = new RegExp(
    `<svg\\b(${ATTRS})\\s${SVG_ATTR}="(${NAME_PART}:${NAME_PART})"(${ATTRS})><\\/svg>`,
    'g'
)

/**
 * Add what the browser needs to draw the icons in a chunk of rendered HTML:
 * one `<style>` in `<head>` for CSS-mode icons, and the inner markup of SVG-mode icons.
 * `emitted` holds the CSS already written for this response (streamed responses come in chunks).
 * The text of each `<style>` is added to `styles`, so the caller can allow it in the CSP.
 */
export async function injectIcons(
    html: string,
    emitted: Set<string>,
    styles: string[] = []
): Promise<string> {
    const cssNames = new Set<string>()
    for (const m of html.matchAll(CSS_RE)) if (!emitted.has(m[1])) cssNames.add(m[1])
    const svgNames = new Set<string>()
    for (const m of html.matchAll(SVG_RE)) svgNames.add(m[2])
    if (!cssNames.size && !svgNames.size) return html

    const data = await resolveMany([...cssNames, ...svgNames])

    if (svgNames.size) {
        html = html.replace(SVG_RE, (match, before: string, full: string, after: string) => {
            const icon = data.get(full)
            if (!icon) return match
            const { attributes, body } = svgParts(icon, full)
            const attrs = before + after
            const size = /\swidth=/.test(attrs)
                ? ''
                : ` width="${escapeAttr(attributes.width)}" height="${escapeAttr(attributes.height)}"`
            return `<svg${before} ${SVG_ATTR}="${full}"${after}${size} viewBox="${escapeAttr(attributes.viewBox)}" data-sv5ui-filled="${full}">${body}</svg>`
        })
    }

    const rules: string[] = []
    const names: string[] = []
    for (const full of cssNames) {
        const icon = data.get(full)
        emitted.add(full)
        if (!icon) continue
        rules.push(iconCSS(icon, full, config))
        names.push(full)
    }
    if (!rules.length) return html
    const css = wrapLayer(rules.join(''), config)
    styles.push(css)
    html = await allowStyleInMeta(html, css)
    const tag = `<style ${STYLE_ATTR}="${names.join(' ')}">${css}</style>`
    const head = html.indexOf('</head>')
    // A later chunk of a streamed response has no <head>; a <style> in <body> still applies.
    return head === -1 ? tag + html : html.slice(0, head) + tag + html.slice(head)
}

// ---------- endpoint ----------

async function serveEndpoint(prefix: string, url: URL, max: number): Promise<Response> {
    const names = (url.searchParams.get('icons') || '').split(',').filter(Boolean)
    if (
        !PART_RE.test(prefix) ||
        !names.length ||
        names.length > max ||
        !names.every((n) => PART_RE.test(n))
    )
        return new Response('Bad icon request', { status: 400 })
    const icons = await resolveIcons(prefix, names)
    if (!icons.size)
        return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } })
    const collection = await getCollection(prefix)
    const json: IconifyJSON = (collection && getIcons(collection, [...icons.keys()])) || {
        prefix,
        icons: {}
    }
    // Icons from the API fallback are added as plain icons.
    for (const [name, icon] of icons)
        if (!json.icons[name] && !json.aliases?.[name]) json.icons[name] = icon
    const notFound = names.filter((n) => !icons.has(n))
    if (notFound.length) json.not_found = notFound
    return new Response(JSON.stringify(json), {
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': CACHE_CONTROL
        }
    })
}

/**
 * SvelteKit `handle`: serves `<base>/_sv5ui-icon/<prefix>.json?icons=a,b` (Iconify API format)
 * and writes the CSS / SVG of every icon into the server-rendered HTML.
 */
export function sv5uiIcon(options: Sv5uiIconHandleOptions = {}): Handle {
    const { preload = [], maxIconsPerRequest = 200 } = options
    for (const prefix of preload) void getCollection(prefix)
    const marker = config.endpoint.replace(/\/$/, '') + '/'

    return async ({ event, resolve }) => {
        state.handle = true
        const { pathname } = event.url
        const at = pathname.lastIndexOf(marker)
        if (at !== -1 && (event.request.method === 'GET' || event.request.method === 'HEAD')) {
            const file = pathname.slice(at + marker.length)
            if (file.endsWith('.json') && !file.includes('/'))
                return serveEndpoint(file.slice(0, -5), event.url, maxIconsPerRequest)
        }

        const emitted = new Set<string>()
        const styles: string[] = []
        const response = await resolve(event, {
            transformPageChunk: ({ html }) => injectIcons(html, emitted, styles)
        })
        await allowStylesInHeaders(response.headers, styles)
        return response
    }
}
