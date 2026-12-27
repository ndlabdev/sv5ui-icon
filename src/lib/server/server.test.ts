import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RequestEvent, ResolveOptions } from '@sveltejs/kit'
import { injectIcons, sv5uiIcon } from './index.js'
import { state } from '../state.js'

const page = (body: string) =>
    `<!doctype html><html><head><meta charset="utf-8"></head><body>${body}</body></html>`

async function run(handle: ReturnType<typeof sv5uiIcon>, url: string, html = '', method = 'GET') {
    const event = {
        url: new URL(url, 'http://localhost'),
        request: new Request(new URL(url, 'http://localhost'), { method })
    }
    const resolve = vi.fn(async (_e: unknown, opts?: ResolveOptions) => {
        const out = (await opts?.transformPageChunk?.({ html, done: true })) ?? html
        return new Response(out, { headers: { 'content-type': 'text/html' } })
    })
    const res = await handle({ event: event as unknown as RequestEvent, resolve: resolve as never })
    return { res, resolve }
}

afterEach(() => vi.unstubAllGlobals())

describe('injectIcons', () => {
    it('puts one <style> with the CSS of every CSS-mode icon into <head>', async () => {
        const html = await injectIcons(
            page(
                '<span data-sv5ui-icon="lucide:house" class="iconify i-lucide:house"></span><span data-sv5ui-icon="logos:svelte-icon"></span>'
            ),
            new Set()
        )
        const style = html.match(/<style data-sv5ui-icon-css="([^"]+)">(.*?)<\/style><\/head>/)!
        expect(style[1]).toBe('lucide:house logos:svelte-icon')
        expect(style[2]).toContain(':where(.i-lucide\\:house){')
        expect(style[2]).toContain(':where(.i-logos\\:svelte-icon){')
    })

    it('writes each icon once per response, and into <body> for chunks without <head>', async () => {
        const emitted = new Set<string>()
        await injectIcons(page('<span data-sv5ui-icon="lucide:house"></span>'), emitted)
        const chunk =
            '<div><span data-sv5ui-icon="lucide:house"></span><span data-sv5ui-icon="mdi:home"></span></div>'
        const out = await injectIcons(chunk, emitted)
        expect(out.startsWith('<style data-sv5ui-icon-css="mdi:home">')).toBe(true)
        expect(out).not.toContain('lucide\\:house')
    })

    it('fills empty SVG-mode icons and leaves unknown ones alone', async () => {
        const html = await injectIcons(
            '<svg data-sv5ui-svg="lucide:house" class="iconify"></svg><svg data-sv5ui-svg="lucide:no-such-icon"></svg><svg class="x" data-sv5ui-svg="logos:svelte-icon" width="2em"></svg>',
            new Set()
        )
        expect(html).toMatch(
            /<svg data-sv5ui-svg="lucide:house" class="iconify" width="1em" height="1em" viewBox="0 0 24 24" data-sv5ui-filled="lucide:house"><g /
        )
        expect(html).toContain('<svg data-sv5ui-svg="lucide:no-such-icon"></svg>')
        expect(html).toMatch(
            /<svg class="x" data-sv5ui-svg="logos:svelte-icon" width="2em" viewBox="0 0 256 308"/
        )
    })

    it('fills SVG-mode icons whose attributes contain ">"', async () => {
        const html = await injectIcons(
            '<svg data-sv5ui-svg="lucide:house" class="[&amp;>path]:stroke-1"></svg><svg class="[&amp;>g]:x" data-sv5ui-svg="lucide:x"></svg>',
            new Set()
        )
        expect(html.match(/data-sv5ui-filled=/g)).toHaveLength(2)
        expect(html).toContain('class="[&amp;>path]:stroke-1"')
    })

    it('ignores invalid names and pages without icons', async () => {
        const html = page('<span data-sv5ui-icon="Bad:Name"></span>')
        expect(await injectIcons(html, new Set())).toBe(html)
    })

    it('serves custom collections and aliases resolved by the component', async () => {
        const html = await injectIcons('<span data-sv5ui-icon="demo:sparkle"></span>', new Set())
        expect(html).toContain(':where(.i-demo\\:sparkle)')
    })
})

describe('handle', () => {
    const handle = sv5uiIcon()

    it('marks the handle as installed', async () => {
        await run(handle, '/')
        expect(state.handle).toBe(true)
    })

    it('allows its style in the CSP header of the page', async () => {
        const event = {
            url: new URL('http://localhost/'),
            request: new Request('http://localhost/')
        }
        const res = await handle({
            event: event as unknown as RequestEvent,
            resolve: (async (_: unknown, opts?: ResolveOptions) => {
                const html = page('<span data-sv5ui-icon="lucide:house"></span>')
                return new Response(await opts?.transformPageChunk?.({ html, done: true }), {
                    headers: { 'content-security-policy': "style-src 'self'" }
                })
            }) as never
        })
        const css = (await res.text()).match(/<style[^>]*>(.*?)<\/style>/)![1]
        const hash = createHash('sha256').update(css).digest('base64')
        expect(res.headers.get('content-security-policy')).toBe(`style-src 'self' 'sha256-${hash}'`)
    })

    it('answers the endpoint in Iconify API format, with cache headers', async () => {
        const { res, resolve } = await run(handle, '/_sv5ui-icon/lucide.json?icons=house,nope')
        expect(resolve).not.toHaveBeenCalled()
        expect(res.status).toBe(200)
        expect(res.headers.get('cache-control')).toContain('max-age=604800')
        const json = await res.json()
        expect(json.prefix).toBe('lucide')
        expect(json.icons.house.body).toContain('<path')
        expect(json.not_found).toEqual(['nope'])
    })

    it('works under a base path', async () => {
        const { res } = await run(handle, '/app/_sv5ui-icon/mdi.json?icons=home')
        expect((await res.json()).icons.home).toBeDefined()
    })

    it.each([
        ['/_sv5ui-icon/lucide.json', 400],
        ['/_sv5ui-icon/lucide.json?icons=../etc', 400],
        ['/_sv5ui-icon/Lucide.json?icons=house', 400],
        [`/_sv5ui-icon/lucide.json?icons=${Array(201).fill('a').join(',')}`, 400]
    ])('rejects %s', async (url, status) => {
        expect((await run(handle, url)).res.status).toBe(status)
    })

    it('passes other methods and paths to the app', async () => {
        expect(
            (await run(handle, '/_sv5ui-icon/lucide.json?icons=house', '', 'POST')).resolve
        ).toHaveBeenCalled()
        const { res } = await run(
            handle,
            '/about',
            page('<span data-sv5ui-icon="lucide:house"></span>')
        )
        expect(await res.text()).toContain('data-sv5ui-icon-css="lucide:house"')
    })

    it('falls back to the Iconify API for collections that are not installed', async () => {
        const fetch = vi.fn(async (_url: string | URL) =>
            Response.json({
                prefix: 'tabler',
                icons: { home: { body: '<path d="M1 1"/>' } },
                width: 24,
                height: 24
            })
        )
        vi.stubGlobal('fetch', fetch)
        const { res } = await run(handle, '/_sv5ui-icon/tabler.json?icons=home')
        expect(String(fetch.mock.calls[0][0])).toBe(
            'https://api.iconify.design/tabler.json?icons=home'
        )
        expect((await res.json()).icons.home.body).toBe('<path d="M1 1"/>')
        // cached: no second request
        await run(handle, '/_sv5ui-icon/tabler.json?icons=home')
        expect(fetch).toHaveBeenCalledOnce()
    })

    it('returns 404 when neither the server bundle nor the API has the icon', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('no', { status: 404 }))
        )
        expect((await run(handle, '/_sv5ui-icon/nosuchset.json?icons=a')).res.status).toBe(404)
    })
})
