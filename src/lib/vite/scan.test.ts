import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectUse, createMatchRegex, extractIconNames, scanDirs } from './scan.js'

const re = createMatchRegex(['lucide', 'mdi', 'simple-icons', 'map'])!

describe('extractIconNames', () => {
    it('finds literal names in Svelte, TS and Markdown', () => {
        const code = `<Icon name="lucide:house" />
            const a = 'mdi:account-circle'; const b = \`simple-icons:github\`
            Use i-lucide:check in Markdown.`
        expect([...extractIconNames(code, re)].sort()).toEqual([
            'lucide:check',
            'lucide:house',
            'mdi:account-circle',
            'simple-icons:github'
        ])
    })
    it('ignores look-alikes inside longer words', () => {
        expect([...extractIconNames('source-map:js foo-lucide:x lucide:house-', re)]).toEqual([])
        expect([...extractIconNames('https://x.dev/lucide:a', re)]).toEqual(['lucide:a'])
    })
    it('returns null with no collections', () => expect(createMatchRegex([])).toBeNull())
})

describe('scanDirs', () => {
    it('reads only the given folders and extensions, skipping node_modules', async () => {
        const root = mkdtempSync(join(tmpdir(), 'sv5i-scan-'))
        mkdirSync(join(root, 'src/routes'), { recursive: true })
        mkdirSync(join(root, 'src/node_modules/x'), { recursive: true })
        writeFileSync(join(root, 'src/routes/+page.svelte'), '<Icon name="lucide:house"/>')
        writeFileSync(join(root, 'src/a.css'), '.x{content:"lucide:css"}')
        writeFileSync(join(root, 'src/node_modules/x/i.js'), '"lucide:nm"')
        writeFileSync(join(root, 'src/b.ts'), '"mdi:home"')
        writeFileSync(join(root, 'src/b.test.ts'), '"mdi:test-only"')
        expect([...(await scanDirs(root, ['lucide', 'mdi']))].sort()).toEqual([
            'lucide:house',
            'mdi:home'
        ])
        expect([
            ...(await scanDirs(root, ['lucide', 'mdi'], { ignoreCollections: ['mdi'] }))
        ]).toEqual(['lucide:house'])
    })
})

describe('collectUse', () => {
    const use = (code: string) => {
        const { used, own } = collectUse(code, { used: new Map(), own: new Set() })
        return { used: [...used], own: [...own] }
    }

    it.each([
        '<Icon name="tabler:home" />',
        '<Icon class="size-5" name={"tabler:home"} />',
        '<ServerIcon\n    name="tabler:home"\n/>',
        '<Button leadingIcon="tabler:home" />',
        "<Button icon={'tabler:home'} />",
        "const items = [{ label: 'Home', icon: 'tabler:home' }]",
        "const icon = 'tabler:home'"
    ])('finds the collection in %j', (code) => {
        expect(use(code).used).toEqual([['tabler', 'tabler:home']])
    })

    it.each([
        '<div class="hover:underline focus:outline-none"></div>',
        "import { readFile } from 'node:fs'",
        '<input name="user:email" />',
        "const key = 'cache:users'",
        '<Icon name={`tabler:${name}`} />'
    ])('finds nothing in %j', (code) => {
        expect(use(code).used).toEqual([])
    })

    it.each([
        "registerIcons({ 'acme:logo': { body: '' } })",
        "addCollection({ prefix: 'acme', icons: {} })"
    ])('knows the app defines the collection in %j', (code) => {
        expect(use(code).own).toEqual(['acme'])
    })

    it('does not take a ternary for a definition', () => {
        expect(use("const icon = open ? 'tabler:x' : 'tabler:menu'").own).toEqual([])
    })
})
