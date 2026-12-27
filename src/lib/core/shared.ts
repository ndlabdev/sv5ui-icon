/**
 * Code shared by the component, the server handle and the Vite plugin.
 * No Node or browser APIs here.
 */

/** One part of an Iconify name: lower-case words joined by single dashes. */
export const NAME_PART = '[a-z0-9]+(?:-[a-z0-9]+)*'
export const PART_RE = new RegExp(`^${NAME_PART}$`)
export const NAME_RE = new RegExp(`^${NAME_PART}:${NAME_PART}$`)

export type IconMode = 'css' | 'svg'

/** Resolved runtime options, written by the Vite plugin into `virtual:sv5ui-icon/config`. */
export interface IconRuntimeConfig {
    /** Default render mode. */
    mode: IconMode
    /** Class prefix of CSS-mode icons: `i-` gives `i-lucide:house`. */
    classPrefix: string
    /** Path of the local icon endpoint, without the base path. */
    endpoint: string
    /** Other names for icons, e.g. `{ close: 'lucide:x' }`. */
    aliases: Record<string, string>
    /** Wrap rules in `:where()` so any class of the app wins. */
    cssWherePseudo: boolean
    /** Put the icon rules in this cascade layer. */
    cssLayer?: string
    /** Use the Iconify API when a collection is not installed. */
    fallbackToApi: boolean | 'server-only' | 'client-only'
    /** Iconify API host used by `fallbackToApi`. */
    iconifyApiEndpoint: string
    /** How long the server waits for the Iconify API while rendering a page (ms). */
    fetchTimeout: number
}

export const defaultConfig: IconRuntimeConfig = {
    mode: 'css',
    classPrefix: 'i-',
    endpoint: '/_sv5ui-icon',
    aliases: {},
    cssWherePseudo: true,
    fallbackToApi: true,
    iconifyApiEndpoint: 'https://api.iconify.design',
    fetchTimeout: 1500
}

/** `lucide:house` → `['lucide', 'house']`; anything else → null. */
export function splitName(full: string): [string, string] | null {
    if (typeof full !== 'string' || !NAME_RE.test(full)) return null
    const i = full.indexOf(':')
    return [full.slice(0, i), full.slice(i + 1)]
}

/** Apply aliases; a leading `i-` from UnoCSS-style names is accepted too. */
export function resolveName(
    name: string | null | undefined,
    aliases: Record<string, string>
): string {
    if (typeof name !== 'string') return ''
    const bare = name.startsWith('i-') && name.includes(':') ? name.slice(2) : name
    return aliases[bare] ?? bare
}

export function escapeSelector(selector: string): string {
    return selector.replace(/([^\w-])/g, '\\$1')
}

export function iconClass(full: string, cfg: Pick<IconRuntimeConfig, 'classPrefix'>): string {
    return cfg.classPrefix + full
}

export function iconSelector(
    full: string,
    cfg: Pick<IconRuntimeConfig, 'classPrefix' | 'cssWherePseudo'>
): string {
    const sel = '.' + escapeSelector(iconClass(full, cfg))
    return cfg.cssWherePseudo ? `:where(${sel})` : sel
}

/** Attribute that marks icons in the rendered HTML, read by the server handle. */
export const CSS_ATTR = 'data-sv5ui-icon'
export const SVG_ATTR = 'data-sv5ui-svg'
/** Attribute on the `<style>` tags the server writes: the icon names they hold. */
export const STYLE_ATTR = 'data-sv5ui-icon-css'
