import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createMatchRegex, extractIconNames, scanDirs } from './scan.js'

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
