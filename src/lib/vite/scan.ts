import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { NAME_PART } from '../core/shared.js'

export interface ScanOptions {
    /** Folders to scan, relative to the Vite root. @default ['src'] */
    dirs?: string[]
    /** File extensions to read. @default ['.svelte', '.ts', '.js', '.md', '.svx'] */
    extensions?: string[]
    /** Collections never picked up by the scan. */
    ignoreCollections?: string[]
    /** Files to skip. @default test and spec files */
    exclude?: RegExp
}

/**
 * Regex for literal icon names of the given collections, e.g. `lucide:house`.
 * Same rule as Nuxt Icon's `createMatchRegex`: a name never starts or ends inside a longer word.
 */
export function createMatchRegex(prefixes: Iterable<string>): RegExp | null {
    const list = [...prefixes].sort((a, b) => b.length - a.length)
    if (!list.length) return null
    const alt = list.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    return new RegExp(`(?<![\\w:-])(?:i-)?(${alt}):(${NAME_PART})(?![\\w-])`, 'g')
}

export function extractIconNames(code: string, re: RegExp, into = new Set<string>()): Set<string> {
    for (const m of code.matchAll(re)) into.add(`${m[1]}:${m[2]}`)
    return into
}

const DEFAULTS = {
    dirs: ['src'],
    extensions: ['.svelte', '.ts', '.js', '.md', '.svx'],
    exclude: /\.(test|spec)\.[cm]?[jt]s$/
}

/** Whether the scan reads this file (absolute path). */
export function isScanned(file: string, root: string, options: ScanOptions = {}): boolean {
    const {
        dirs = DEFAULTS.dirs,
        extensions = DEFAULTS.extensions,
        exclude = DEFAULTS.exclude
    } = options
    return (
        dirs.some((d) => {
            const path = relative(join(root, d), file)
            return !path.startsWith('..') && !/(^|[\\/])(\.|node_modules[\\/])/.test(path)
        }) &&
        extensions.some((x) => file.endsWith(x)) &&
        !exclude.test(basename(file))
    )
}

async function* walk(dir: string, exts: string[], exclude: RegExp): AsyncGenerator<string> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        const p = join(dir, entry.name)
        if (entry.isDirectory()) yield* walk(p, exts, exclude)
        else if (exts.some((x) => entry.name.endsWith(x)) && !exclude.test(entry.name)) yield p
    }
}

/** `createMatchRegex` without the collections the options ignore. */
export function scanRegex(prefixes: Iterable<string>, options: ScanOptions = {}): RegExp | null {
    const ignored = new Set(options.ignoreCollections)
    return createMatchRegex([...prefixes].filter((p) => !ignored.has(p)))
}

export async function scanDirs(
    root: string,
    prefixes: Iterable<string>,
    options: ScanOptions = {}
): Promise<Set<string>> {
    const {
        dirs = DEFAULTS.dirs,
        extensions = DEFAULTS.extensions,
        exclude = DEFAULTS.exclude
    } = options
    const re = scanRegex(prefixes, options)
    const names = new Set<string>()
    if (!re) return names
    for (const d of dirs) {
        const dir = join(root, d)
        if (!existsSync(dir)) continue
        for await (const file of walk(dir, extensions, exclude))
            extractIconNames(await readFile(file, 'utf8'), re, names)
    }
    return names
}
