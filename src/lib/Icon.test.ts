import { describe, expect, it, vi } from 'vitest'
import { render } from 'svelte/server'
import Icon from './Icon.svelte'

const body = (props: Record<string, unknown>) => render(Icon, { props: props as never }).body

describe('Icon (server render)', () => {
    it('renders a CSS-mode span the server handle can find', () => {
        const html = body({ name: 'lucide:house' })
        expect(html).toContain(
            '<span data-sv5ui-icon="lucide:house" class="iconify i-lucide:house" aria-hidden="true"></span>'
        )
    })

    it('resolves aliases from the plugin options', () => {
        expect(body({ name: 'close' })).toContain('data-sv5ui-icon="lucide:x"')
    })

    it('turns size, colour, flip and rotate into inline style', () => {
        const html = body({
            name: 'lucide:house',
            size: 20,
            color: 'red',
            flipH: true,
            rotate: 90,
            style: 'margin:0'
        })
        expect(html).toContain(
            'style="font-size:20px;color:red;transform:rotate(90deg) scale(-1,1);margin:0"'
        )
        expect(body({ name: 'lucide:house', size: '1.5rem' })).toContain('font-size:1.5rem')
    })

    it('is labelled as an image when given a label, hidden otherwise', () => {
        const html = body({ name: 'lucide:house', 'aria-label': 'Home' })
        expect(html).toContain('role="img"')
        expect(html).toContain('aria-label="Home"')
        expect(html).not.toContain('aria-hidden')
    })

    it('keeps extra classes and attributes', () => {
        const html = body({ name: 'lucide:house', class: 'text-primary', 'data-x': '1' })
        expect(html).toContain('class="iconify i-lucide:house text-primary"')
        expect(html).toContain('data-x="1"')
    })

    it('renders an empty SVG placeholder in SVG mode', () => {
        expect(body({ name: 'lucide:house', mode: 'svg' })).toContain(
            '<svg data-sv5ui-svg="lucide:house" xmlns="http://www.w3.org/2000/svg" class="iconify" aria-hidden="true"></svg>'
        )
    })

    it('renders no icon marker for an invalid name', () => {
        const html = body({ name: 'not a name' })
        expect(html).not.toContain('data-sv5ui-icon')
        expect(html).toContain('class="iconify"')
    })

    it.each([undefined, null])('renders no icon marker when the name is %s', (name) => {
        expect(body({ name })).not.toContain('data-sv5ui-icon')
        expect(body({ name, mode: 'svg' })).not.toContain('data-sv5ui-svg')
    })

    it('warns once when the server handle is missing', async () => {
        vi.resetModules()
        const { state, warnIfNoHandle } = await import('./state.js')
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        warnIfNoHandle()
        warnIfNoHandle()
        expect(warn).toHaveBeenCalledOnce()
        expect(String(warn.mock.calls[0][0])).toMatch(/server handle is not installed/)
        state.handle = true
        state.warnedNoHandle = false
        warnIfNoHandle()
        expect(warn).toHaveBeenCalledOnce()
        warn.mockRestore()
    })
})
