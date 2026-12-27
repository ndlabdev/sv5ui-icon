import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { ResolvedConfig } from 'vite'
import { sv5uiIcon, type Sv5uiIconOptions } from './index.js'

/** A tiny app folder that sees this package's installed @iconify-json sets. */
function makeApp(files: Record<string, string>, pkg: object = {}) {
    const root = mkdtempSync(join(tmpdir(), 'sv5i-app-'))
    symlinkSync(join(process.cwd(), 'node_modules'), join(root, 'node_modules'))
    writeFileSync(join(root, 'package.json'), JSON.stringify(pkg))
    for (const [path, content] of Object.entries(files)) {
        mkdirSync(join(root, path, '..'), { recursive: true })
        writeFileSync(join(root, path), content)
    }
    return root
}

function setup(root: string, options: Sv5uiIconOptions = {}, command: 'build' | 'serve' = 'build') {
    const plugin = sv5uiIcon(options)
    const logger = { info: vi.fn(), warn: vi.fn() }
    ;(plugin.configResolved as (c: unknown) => void)({
        root,
        command,
        logger
    } as unknown as ResolvedConfig)
    const ctx = {
        error: (msg: string) => {
            throw new Error(msg)
        },
        warn: vi.fn()
    }
    const load = async (id: string) =>
        (plugin.load as (this: unknown, id: string) => Promise<string>).call(ctx, '\0' + id)
    return { plugin, load, ctx, logger }
}

const evalModule = async (code: string) =>
    import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

describe('sv5uiIcon vite plugin', () => {
    it('keeps the runtime out of pre-bundling and SSR externals', () => {
        const config = (sv5uiIcon().config as () => Record<string, any>)()
        expect(config.optimizeDeps.exclude).toContain('sv5ui-icon')
        expect(config.ssr.noExternal).toContain('sv5ui-icon')
    })

    it('writes the runtime config with defaults', async () => {
        const { load } = setup(makeApp({}), {
            classPrefix: 'icon-',
            aliases: { close: 'lucide:x' }
        })
        const { default: config } = await evalModule(await load('virtual:sv5ui-icon/config'))
        expect(config).toMatchObject({
            mode: 'css',
            classPrefix: 'icon-',
            endpoint: '/_sv5ui-icon',
            fallbackToApi: true
        })
    })

    it('rejects an alias that is not prefix:name', () => {
        expect(() => sv5uiIcon({ aliases: { bad: 'house' } })).toThrow(/alias "bad"/)
    })

    it('bundles scanned names, listed icons and alias targets for the browser', async () => {
        const root = makeApp({
            'src/routes/+page.svelte': '<Icon name="lucide:house"/> "mdi:not-a-real-icon"'
        })
        const { load } = setup(root, { icons: ['mdi:account'], aliases: { close: 'lucide:x' } })
        const { icons } = await evalModule(await load('virtual:sv5ui-icon/client-bundle'))
        expect(Object.keys(icons).sort()).toEqual(['lucide:house', 'lucide:x', 'mdi:account'])
        expect(icons['lucide:house'].body).toContain('<path')
    })

    it('fails the build when a listed icon does not exist', async () => {
        const { load } = setup(makeApp({}), { icons: ['lucide:does-not-exist'] })
        await expect(load('virtual:sv5ui-icon/client-bundle')).rejects.toThrow(
            /lucide:does-not-exist/
        )
    })

    it('enforces sizeLimitKb and warns near it', async () => {
        const many = Array.from({ length: 40 }, (_, i) => `"mdi:numeric-${i % 10}-box"`).join(' ')
        const root = makeApp({
            'src/a.ts': many + ' "mdi:account" "mdi:home" "mdi:airplane" "mdi:car"'
        })
        await expect(
            setup(root, { sizeLimitKb: 1 }).load('virtual:sv5ui-icon/client-bundle')
        ).rejects.toThrow(/over sizeLimitKb/)
        const near = setup(root, { sizeLimitKb: 4 })
        await near.load('virtual:sv5ui-icon/client-bundle')
        expect(near.ctx.warn).toHaveBeenCalledWith(expect.stringMatching(/close to sizeLimitKb/))
        const off = setup(root, { sizeLimitKb: 0 })
        await expect(off.load('virtual:sv5ui-icon/client-bundle')).resolves.toContain('mdi:account')
    })

    it('makes one lazy import per installed collection for the server', async () => {
        const code = await setup(makeApp({})).load('virtual:sv5ui-icon/server-collections')
        expect(code).toMatch(
            /"lucide": \(\) => import\(".*@iconify-json[\\/]lucide[\\/]icons\.json"\)/
        )
        const { collections } = await evalModule(
            (
                await setup(makeApp({}), { collections: ['mdi'] }).load(
                    'virtual:sv5ui-icon/server-collections'
                )
            ).replace(/import\("([^"]+)"\)/g, 'import("file://$1", { with: { type: "json" } })')
        )
        expect(Object.keys(collections)).toEqual(['mdi'])
        expect((await collections.mdi()).icons.account).toBeDefined()
    })

    it('switches to remote collections for Cloudflare builds in auto mode', async () => {
        const root = makeApp({}, { devDependencies: { '@sveltejs/adapter-cloudflare': '*' } })
        const build = await setup(root, {}, 'build').load('virtual:sv5ui-icon/server-collections')
        expect(build).toContain(
            'fromUrl("https://cdn.jsdelivr.net/npm/@iconify-json/lucide/icons.json")'
        )
        const dev = await setup(root, {}, 'serve').load('virtual:sv5ui-icon/server-collections')
        expect(dev).not.toContain('fromUrl("')
        const custom = await setup(root, {
            serverBundle: { remote: (p) => `https://cdn.example/${p}.json` }
        }).load('virtual:sv5ui-icon/server-collections')
        expect(custom).toContain('fromUrl("https://cdn.example/lucide.json")')
    })

    it('serves custom collections inline and bundles all their icons', async () => {
        const root = makeApp({
            'icons/Star.svg': '<svg viewBox="0 0 16 16"><path d="M0 0h16v16H0z"/></svg>'
        })
        const opts = { customCollections: [{ prefix: 'my', dir: 'icons' }] }
        const { icons } = await evalModule(
            await setup(root, opts).load('virtual:sv5ui-icon/client-bundle')
        )
        expect(Object.keys(icons)).toContain('my:star')
        const { collections } = await evalModule(
            await setup(root, { ...opts, collections: [] }).load(
                'virtual:sv5ui-icon/server-collections'
            )
        )
        expect((await collections.my()).icons.star).toBeDefined()
    })
})
