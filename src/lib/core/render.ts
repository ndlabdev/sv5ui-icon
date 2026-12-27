import type { IconifyIcon } from '@iconify/types'
import { getIconCSS } from '@iconify/utils/lib/css/icon'
import { iconToSVG } from '@iconify/utils/lib/svg/build'
import { iconSelector, type IconRuntimeConfig } from './shared.js'

/**
 * CSS rule for one icon. Iconify picks a mask (single colour, follows `currentColor`)
 * or a background image (multicolour icons such as logos).
 */
export function iconCSS(
    icon: IconifyIcon,
    full: string,
    cfg: Pick<IconRuntimeConfig, 'classPrefix' | 'cssWherePseudo'>
): string {
    return getIconCSS(icon, { iconSelector: iconSelector(full, cfg), format: 'compressed' })
}

export function wrapLayer(css: string, cfg: Pick<IconRuntimeConfig, 'cssLayer'>): string {
    return cfg.cssLayer && css ? `@layer ${cfg.cssLayer}{${css}}` : css
}

const ID_RE = /\sid="(\S+)"/g

/**
 * Give the ids inside an icon a stable prefix so server and client write the same markup
 * (Iconify's own `replaceIDs` uses a random suffix).
 */
export function prefixIDs(body: string, prefix: string): string {
    const ids = new Set(Array.from(body.matchAll(ID_RE), (m) => m[1]))
    let index = 0
    for (const id of ids) {
        const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        body = body.replace(
            new RegExp(`([#;"])(${escaped})([")]|\\.[a-z])`, 'g'),
            `$1${prefix}${index++}\0$3`
        )
    }
    return body.replace(/\0/g, '')
}

export interface SvgParts {
    attributes: { width: string; height: string; viewBox: string }
    body: string
}

/** Attributes and inner markup of an SVG-mode icon, 1em tall like the text around it. */
export function svgParts(icon: IconifyIcon, full: string): SvgParts {
    const { attributes, body } = iconToSVG(icon, { height: '1em' })
    return {
        attributes: {
            width: String(attributes.width),
            height: String(attributes.height),
            viewBox: attributes.viewBox
        },
        body: prefixIDs(body, `sv5i-${full.replace(':', '-')}-`)
    }
}

export function escapeAttr(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}
