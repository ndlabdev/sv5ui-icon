import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
    discoverCollections,
    findCollectionFile,
    loadCustomCollection,
    normalizeIconName
} from './collections.js'

const root = process.cwd()

describe('installed collections', () => {
    it('discovers @iconify-json packages', () => {
        const { prefixes } = discoverCollections(root)
        expect(prefixes).toEqual(expect.arrayContaining(['logos', 'lucide', 'mdi']))
        expect(findCollectionFile('lucide', root)).toMatch(
            /@iconify-json[\\/]lucide[\\/]icons\.json$/
        )
        expect(findCollectionFile('not-installed', root)).toBeNull()
    })
})

describe('custom collections', () => {
    it('normalizes file names to kebab-case', () => {
        expect(normalizeIconName('BrandMark')).toBe('brand-mark')
        expect(normalizeIconName('brand/Logo_2')).toBe('brand-logo-2')
    })
    it('reads a folder of SVG files', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'sv5i-custom-'))
        mkdirSync(join(dir, 'icons/sub'), { recursive: true })
        writeFileSync(
            join(dir, 'icons/Star.svg'),
            '<?xml version="1.0"?><svg viewBox="0 0 16 16"><path d="M0 0h16v16H0z"/></svg>'
        )
        writeFileSync(
            join(dir, 'icons/sub/dot.svg'),
            '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>'
        )
        writeFileSync(join(dir, 'icons/broken.svg'), 'not svg')
        const warn = vi.fn()
        const flat = await loadCustomCollection({ prefix: 'my', dir: 'icons' }, dir, warn)
        expect(Object.keys(flat.icons)).toEqual(['star'])
        expect(flat.icons.star).toMatchObject({ width: 16, height: 16 })
        expect(warn).toHaveBeenCalledOnce()
        const deep = await loadCustomCollection(
            { prefix: 'my', dir: 'icons', recursive: true },
            dir,
            () => {}
        )
        expect(Object.keys(deep.icons).sort()).toEqual(['star', 'sub-dot'])
    })
    it('rejects a prefix that is not kebab-case', async () => {
        await expect(loadCustomCollection({ prefix: 'My', dir: '.' }, root)).rejects.toThrow(
            /kebab-case/
        )
    })
})
