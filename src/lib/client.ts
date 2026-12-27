// Browser side. Icons rendered by the server already have their CSS or SVG; this module
// covers icons that appear later (client navigation, a name that changes).
import type { IconifyIcon, IconifyJSON } from '@iconify/types'
import { getIconData } from '@iconify/utils/lib/icon-set/get-icon'
import * as paths from '$app/paths'
import config from 'virtual:sv5ui-icon/config'
import { icons as bundled } from 'virtual:sv5ui-icon/client-bundle'
import { STYLE_ATTR, SVG_ATTR, splitName } from './core/shared.js'
import { iconCSS, svgParts, wrapLayer } from './core/render.js'

/** Base path of the app. SvelteKit 3 only has `resolve`; SvelteKit before 2.26 only has `base`. */
function basePath(): string {
    const { resolve, base } = paths as { resolve?: (path: string) => string; base?: string }
    return resolve ? resolve('/').replace(/\/$/, '') : (base ?? '')
}

const loaded = new Map<string, IconifyIcon>()
const pending = new Map<string, Promise<IconifyIcon | null>>()
const queue = new Map<string, Map<string, (icon: IconifyIcon | null) => void>>()
let scheduled = false

/** Icon data that is available right now, without a request. */
export function getLoadedIcon(full: string): IconifyIcon | undefined {
    return loaded.get(full) ?? bundled[full]
}

/** Add icon data yourself, e.g. from your own bundle. */
export function addIcon(full: string, icon: IconifyIcon): void {
    loaded.set(full, icon)
}

function chunkNames(names: string[]): string[][] {
    // Stay well under URL length limits (Nuxt Icon splits at 2000 characters too).
    const chunks: string[][] = [[]]
    let length = 0
    for (const n of names) {
        if (length + n.length > 2000 && chunks.at(-1)!.length) {
            chunks.push([])
            length = 0
        }
        chunks.at(-1)!.push(n)
        length += n.length + 1
    }
    return chunks
}

async function fetchJSON(url: string, prefix: string): Promise<IconifyJSON | null> {
    try {
        const res = await fetch(url)
        if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null
        const data = (await res.json()) as IconifyJSON
        return data && data.prefix === prefix && data.icons ? data : null
    } catch {
        return null
    }
}

function clientMayUseApi(): boolean {
    return config.fallbackToApi === true || config.fallbackToApi === 'client-only'
}

async function fetchCollection(prefix: string, names: string[]): Promise<IconifyJSON | null> {
    const list = names.join(',')
    const local = await fetchJSON(
        `${basePath()}${config.endpoint}/${prefix}.json?icons=${list}`,
        prefix
    )
    const missing = names.filter((n) => !local || !getIconData(local, n))
    if (!missing.length || !clientMayUseApi()) return local
    const remote = await fetchJSON(
        `${config.iconifyApiEndpoint.replace(/\/$/, '')}/${prefix}.json?icons=${missing.join(',')}`,
        prefix
    )
    if (!local) return remote
    if (!remote) return local
    return {
        ...local,
        icons: { ...local.icons, ...remote.icons },
        aliases: { ...local.aliases, ...remote.aliases }
    }
}

function flush(): void {
    scheduled = false
    const batches = [...queue]
    queue.clear()
    for (const [prefix, waiting] of batches) {
        for (const names of chunkNames([...waiting.keys()])) {
            fetchCollection(prefix, names).then((data) => {
                for (const name of names) {
                    const icon = data ? getIconData(data, name) : null
                    if (icon) loaded.set(`${prefix}:${name}`, icon)
                    else pending.delete(`${prefix}:${name}`) // allow a later retry
                    waiting.get(name)!(icon)
                }
            })
        }
    }
}

/** Icon data from memory, the client bundle, the app's endpoint, then the Iconify API. */
export function loadIcon(full: string): Promise<IconifyIcon | null> {
    const now = getLoadedIcon(full)
    if (now) return Promise.resolve(now)
    const parts = splitName(full)
    if (!parts) return Promise.resolve(null)
    let p = pending.get(full)
    if (!p) {
        p = new Promise((resolve) => {
            const [prefix, name] = parts
            let waiting = queue.get(prefix)
            if (!waiting) queue.set(prefix, (waiting = new Map()))
            waiting.set(name, resolve)
            if (!scheduled) {
                scheduled = true
                // One request per collection for every icon of the same render.
                queueMicrotask(flush)
            }
        })
        pending.set(full, p)
    }
    return p
}

// ---------- CSS mode ----------

const hasCSS = new Set<string>()
let scanned = false
let styleEl: HTMLStyleElement | undefined
let adopted: CSSStyleSheet | undefined

function scanServerStyles(): void {
    scanned = true
    for (const el of document.querySelectorAll<HTMLStyleElement>(`style[${STYLE_ATTR}]`))
        for (const n of (el.getAttribute(STYLE_ATTR) || '').split(' ')) if (n) hasCSS.add(n)
}

function insertCSS(full: string, icon: IconifyIcon): void {
    if (hasCSS.has(full)) return
    hasCSS.add(full)
    const css = wrapLayer(iconCSS(icon, full, config), config)
    if (adopted) {
        adopted.insertRule(css)
        return
    }
    if (!styleEl) {
        styleEl = document.createElement('style')
        styleEl.setAttribute('data-sv5ui-icon-client', '')
        // Before the app's own styles, so they win when specificity is equal (same as Nuxt Icon).
        const first = config.cssLayer
            ? null
            : document.head.querySelector('style, link[rel="stylesheet"]')
        if (first) document.head.insertBefore(styleEl, first)
        else document.head.appendChild(styleEl)
    }
    styleEl.appendChild(document.createTextNode(css))
    // A strict CSP blocks inline <style> (it then has no sheet), but not constructed sheets.
    if (!styleEl.sheet && 'adoptedStyleSheets' in document) {
        styleEl.remove()
        adopted = new CSSStyleSheet()
        adopted.insertRule(css)
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, adopted]
    }
}

/** Make sure the CSS rule of an icon exists. Synchronous when the data is already here. */
export function ensureCSS(full: string): void {
    if (typeof document === 'undefined') return
    if (!scanned) scanServerStyles()
    if (hasCSS.has(full)) return
    const icon = getLoadedIcon(full)
    if (icon) return insertCSS(full, icon)
    loadIcon(full).then((data) => data && insertCSS(full, data))
}

// ---------- SVG mode ----------

function applySvg(node: SVGSVGElement, full: string, icon: IconifyIcon): void {
    const { attributes, body } = svgParts(icon, full)
    if (!node.hasAttribute('width') || node.dataset.sv5uiSized === '') {
        node.setAttribute('width', attributes.width)
        node.setAttribute('height', attributes.height)
        node.dataset.sv5uiSized = ''
    }
    node.setAttribute('viewBox', attributes.viewBox)
    node.innerHTML = body
    node.dataset.sv5uiFilled = full
}

/**
 * Attachment for SVG-mode icons. The server fills the SVG it rendered; the client only
 * fills an SVG that is still empty or now shows another icon.
 */
export function fillSvg(node: SVGSVGElement, full: string): void {
    const filledByServer =
        !node.dataset.sv5uiFilled && node.getAttribute(SVG_ATTR) === full && node.hasChildNodes()
    if (filledByServer || node.dataset.sv5uiFilled === full) {
        node.dataset.sv5uiFilled = full
        return
    }
    const icon = getLoadedIcon(full)
    if (icon) return applySvg(node, full, icon)
    loadIcon(full).then((data) => {
        if (data && node.getAttribute(SVG_ATTR) === full) applySvg(node, full, data)
    })
}
