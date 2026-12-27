import { describe, expect, it } from 'vitest'
import { iconCSS, prefixIDs, svgParts, wrapLayer } from './render.js'

const cfg = { classPrefix: 'i-', cssWherePseudo: true }
const mono = { body: '<path fill="currentColor" d="M0 0h24v24H0z"/>', width: 24, height: 24 }
const color = { body: '<path fill="#ff3e00" d="M0 0h32v24H0z"/>', width: 32, height: 24 }

describe('iconCSS', () => {
    it('uses a mask for one-colour icons, so the icon follows currentColor', () => {
        const css = iconCSS(mono, 'x:mono', cfg)
        expect(css.startsWith(':where(.i-x\\:mono){')).toBe(true)
        expect(css).toContain('mask-image:var(--svg)')
        expect(css).toContain('background-color:currentColor')
    })
    it('uses a background image for multicolour icons and keeps the aspect ratio', () => {
        const css = iconCSS(color, 'x:color', cfg)
        expect(css).toContain('background-image:url(')
        expect(css).not.toContain('mask-image')
        expect(css).toContain('width:1.34em')
    })
})

describe('wrapLayer', () => {
    it('wraps only when a layer is set', () => {
        expect(wrapLayer('a{}', {})).toBe('a{}')
        expect(wrapLayer('a{}', { cssLayer: 'icons' })).toBe('@layer icons{a{}}')
        expect(wrapLayer('', { cssLayer: 'icons' })).toBe('')
    })
})

describe('svg', () => {
    it('gives ids a stable prefix and updates references', () => {
        const body =
            '<defs><linearGradient id="a"/></defs><path fill="url(#a)" id="b"/><use href="#b"/>'
        const out = prefixIDs(body, 'p-')
        expect(out).toBe(
            '<defs><linearGradient id="p-0"/></defs><path fill="url(#p-0)" id="p-1"/><use href="#p-1"/>'
        )
        expect(prefixIDs(body, 'p-')).toBe(out)
    })
    it('is 1em tall with the width from the aspect ratio', () => {
        expect(svgParts(color, 'x:color').attributes).toEqual({
            width: '1.34em',
            height: '1em',
            viewBox: '0 0 32 24'
        })
    })
})
