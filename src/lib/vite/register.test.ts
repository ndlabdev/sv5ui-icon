import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compile } from 'svelte/compiler'
import { describe, expect, it, vi } from 'vitest'
import { addModuleImport, isLayout } from './register.js'
import { sv5uiIcon, type Sv5uiIconOptions } from './index.js'

const REGISTER = 'virtual:sv5ui-icon/register'

function makeApp(pkg: object, sv5uiVersion?: string) {
    const root = mkdtempSync(join(tmpdir(), 'sv5i-register-'))
    writeFileSync(join(root, 'package.json'), JSON.stringify(pkg))
    if (sv5uiVersion) {
        mkdirSync(join(root, 'node_modules/sv5ui'), { recursive: true })
        writeFileSync(
            join(root, 'node_modules/sv5ui/package.json'),
            JSON.stringify({ version: sv5uiVersion })
        )
    }
    return root
}

function transformLayout(root: string, options?: Sv5uiIconOptions) {
    const plugin = sv5uiIcon(options)
    const logger = { info: vi.fn(), warn: vi.fn() }
    ;(plugin.configResolved as (c: unknown) => void)({ root, command: 'build', logger })
    const transform = plugin.transform as (code: string, id: string) => { code: string } | undefined
    const result = transform('<p>Hi</p>', join(root, 'src/routes/+layout.svelte'))
    return { code: result?.code, warnings: logger.warn.mock.calls.map(([m]) => String(m)) }
}

describe('registering with sv5ui', () => {
    it.each(['dependencies', 'devDependencies', 'peerDependencies'])(
        'is on when sv5ui is in %s',
        (field) => {
            const { code, warnings } = transformLayout(
                makeApp({ [field]: { sv5ui: '^3.0.0' } }, '3.0.0')
            )
            expect(code).toContain(REGISTER)
            expect(warnings).toEqual([])
        }
    )

    it('is off without sv5ui, even when it is installed next to the app', () => {
        expect(transformLayout(makeApp({}, '3.0.0')).code).toBeUndefined()
    })

    it('follows the sv5ui option', () => {
        const app = makeApp({ dependencies: { sv5ui: '^3.0.0' } }, '3.0.0')
        expect(transformLayout(app, { sv5ui: false }).code).toBeUndefined()
        expect(transformLayout(makeApp({}), { sv5ui: true }).code).toContain(REGISTER)
    })

    it.each([
        ['2.12.1', false],
        ['1.20.0', false],
        ['2.13.0', true],
        ['3.0.0-rc.1', true]
    ])('with sv5ui %s: %s', (version, supported) => {
        const { code, warnings } = transformLayout(
            makeApp({ dependencies: { sv5ui: '*' } }, version)
        )
        expect(code !== undefined).toBe(supported)
        if (supported) expect(warnings).toEqual([])
        else expect(warnings[0]).toContain(`sv5ui ${version} cannot register icons`)
    })

    it('registers the browser bundle', async () => {
        const plugin = sv5uiIcon()
        const resolved = (plugin.resolveId as (id: string) => string)(REGISTER)
        const code = await (plugin.load as (id: string) => Promise<string>)(resolved)
        expect(code).toContain("import { registerIcons } from 'sv5ui'")
        expect(code).toContain("from 'virtual:sv5ui-icon/client-bundle'")
    })
})

describe('isLayout', () => {
    it.each([
        '/app/src/routes/+layout.svelte',
        '/app/src/pages/(shop)/+layout@.svelte',
        'C:\\app\\src\\routes\\+layout.svelte',
        '/app/node_modules/@sveltejs/kit/src/runtime/components/svelte-5/layout.svelte',
        '/app/node_modules/.pnpm/x/node_modules/@sveltejs/kit/src/runtime/components/layout.svelte'
    ])('accepts %s', (id) => expect(isLayout(id)).toBe(true))

    it.each([
        '/app/src/routes/+page.svelte',
        '/app/src/routes/+layout.ts',
        '/app/src/routes/+layout.svelte?raw',
        '/app/src/routes/+layout.svelte?svelte&type=style&lang.css',
        '/app/src/lib/layout.svelte',
        '/app/node_modules/other/+layout.svelte'
    ])('leaves %s alone', (id) => expect(isLayout(id)).toBe(false))
})

describe('addModuleImport', () => {
    const add = (code: string) => addModuleImport(code, REGISTER)
    const statement = `import "${REGISTER}";`

    it.each([
        '<script module>\n    const a = 1\n</script>',
        '<script lang="ts" module>\n    const a: number = 1\n</script>',
        '<script module lang="ts">\n    const a: number = 1\n</script>',
        '<script context="module">\n    const a = 1\n</script>',
        '<!-- <script module></script> -->\n<script>let b = 2</script>\n<script module>\n    const a = 1\n</script>'
    ])('uses the module script of %j', (code) => {
        const result = add(code)
        expect(result.replace(statement, '')).toBe(code)
        expect(result).toContain(`${statement}\n    const a`)
        expect(() => compile(result, {})).not.toThrow()
    })

    it.each([
        '<p>Hi</p>',
        '<script lang="ts">\n    let { children } = $props()\n</script>\n{@render children()}',
        '<svelte:head><script type="module" src="/a.js"></script></svelte:head>',
        '<script data-kind="a module b">\n    let c = 1\n</script>{c}',
        '<script>\n    const text = "<script module>"\n</script>{text}',
        '<!-- <script module></script> -->'
    ])('adds a module script to %j', (code) => {
        const result = add(code)
        expect(result).toBe(`<script module>${statement}</script>${code}`)
        expect(() => compile(result, {})).not.toThrow()
    })
})
