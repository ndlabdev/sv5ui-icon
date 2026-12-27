// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

async function fresh() {
    vi.resetModules()
    document.head.innerHTML = ''
    return import('./client.js')
}

const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => vi.unstubAllGlobals())

describe('endpoint URL', () => {
    it.each([
        ['SvelteKit 3', { resolve: (path: string) => '/app' + path }, '/app'],
        ['SvelteKit 2.12', { base: '/app' }, '/app'],
        ['no base path', { resolve: (path: string) => path }, '']
    ])('%s', async (_label, paths, base) => {
        const fetch = vi.fn(async (_url: string) =>
            json({ prefix: 'mdi', icons: { airplane: { body: '<path/>' } } })
        )
        vi.stubGlobal('fetch', fetch)
        vi.doMock('$app/paths', () => ({ resolve: undefined, base: undefined, ...paths }))
        const { loadIcon } = await fresh()
        await loadIcon('mdi:airplane')
        vi.doUnmock('$app/paths')
        expect(fetch).toHaveBeenCalledWith(`${base}/_sv5ui-icon/mdi.json?icons=airplane`)
    })
})

describe('CSS mode in the browser', () => {
    it('inserts the rule of a bundled icon synchronously, without a request', async () => {
        const fetch = vi.fn()
        vi.stubGlobal('fetch', fetch)
        const { ensureCSS } = await fresh()
        ensureCSS('lucide:house') // in the playground bundle (scanned from src/routes)
        const css = document.head.querySelector('style[data-sv5ui-icon-client]')!.textContent!
        expect(css).toContain(':where(.i-lucide\\:house){')
        ensureCSS('lucide:house')
        expect(css.match(/i-lucide\\:house/g)).toHaveLength(1)
        expect(fetch).not.toHaveBeenCalled()
    })

    it('does nothing for icons whose CSS came from the server', async () => {
        const fetch = vi.fn()
        vi.stubGlobal('fetch', fetch)
        const { ensureCSS } = await fresh()
        document.head.innerHTML = '<style data-sv5ui-icon-css="mdi:airplane lucide:house"></style>'
        ensureCSS('mdi:airplane')
        ensureCSS('lucide:house')
        expect(document.head.querySelector('style[data-sv5ui-icon-client]')).toBeNull()
        expect(fetch).not.toHaveBeenCalled()
    })

    it('loads unknown icons with one request per collection', async () => {
        const fetch = vi.fn(async (url: string) => {
            const u = new URL(url, 'http://localhost')
            const names = u.searchParams.get('icons')!.split(',')
            return json({
                prefix: 'mdi',
                icons: Object.fromEntries(names.map((n) => [n, { body: `<path id="${n}"/>` }]))
            })
        })
        vi.stubGlobal('fetch', fetch)
        const { ensureCSS, loadIcon } = await fresh()
        ensureCSS('mdi:airplane')
        ensureCSS('mdi:car')
        await loadIcon('mdi:car')
        expect(fetch).toHaveBeenCalledOnce()
        expect(fetch.mock.calls[0][0]).toBe('/_sv5ui-icon/mdi.json?icons=airplane,car')
        const css = document.head.querySelector('style[data-sv5ui-icon-client]')!.textContent!
        expect(css).toContain('i-mdi\\:airplane')
        expect(css).toContain('i-mdi\\:car')
    })

    it('falls back to the Iconify API when the app endpoint does not have the icon', async () => {
        const fetch = vi.fn(async (url: string) =>
            url.startsWith('/_sv5ui-icon/')
                ? new Response('<html>404</html>', {
                      status: 404,
                      headers: { 'content-type': 'text/html' }
                  })
                : json({ prefix: 'tabler', icons: { home: { body: '<path/>' } } })
        )
        vi.stubGlobal('fetch', fetch)
        const { loadIcon } = await fresh()
        const icon = await loadIcon('tabler:home')
        expect(icon?.body).toBe('<path/>')
        expect(fetch.mock.calls.map((c) => c[0])).toEqual([
            '/_sv5ui-icon/tabler.json?icons=home',
            'https://api.iconify.design/tabler.json?icons=home'
        ])
    })

    it('resolves null for an icon nobody has, and can retry later', async () => {
        const fetch = vi.fn(async () => json({ prefix: 'mdi', icons: {}, not_found: ['nope'] }))
        vi.stubGlobal('fetch', fetch)
        const { loadIcon } = await fresh()
        expect(await loadIcon('mdi:nope')).toBeNull()
        expect(await loadIcon('bad name')).toBeNull()
        await loadIcon('mdi:nope')
        expect(fetch.mock.calls.length).toBeGreaterThan(2)
    })
})

describe('SVG mode in the browser', () => {
    const svg = (attrs: string, inner = '') => {
        document.body.innerHTML = `<svg ${attrs}>${inner}</svg>`
        return document.body.firstElementChild as SVGSVGElement
    }

    it('keeps the markup the server wrote', async () => {
        const { fillSvg } = await fresh()
        const node = svg(
            'data-sv5ui-svg="lucide:house" data-sv5ui-filled="lucide:house" viewBox="0 0 24 24"',
            '<g id="server"/>'
        )
        fillSvg(node, 'lucide:house')
        expect(node.innerHTML).toBe('<g id="server"></g>')
    })

    it('fills an empty SVG from the bundle, and again when the name changes', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => json({ prefix: 'mdi', icons: { car: { body: '<path d="car"/>' } } }))
        )
        const { fillSvg } = await fresh()
        const node = svg('data-sv5ui-svg="lucide:house"')
        fillSvg(node, 'lucide:house')
        expect(node.getAttribute('viewBox')).toBe('0 0 24 24')
        expect(node.getAttribute('height')).toBe('1em')
        expect(node.innerHTML).toContain('<path')
        node.setAttribute('data-sv5ui-svg', 'mdi:car')
        fillSvg(node, 'mdi:car')
        await vi.waitFor(() => expect(node.innerHTML).toBe('<path d="car"></path>'))
    })
})
