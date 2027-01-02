import { existsSync, readdirSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, parse, relative } from 'node:path'
import type { IconifyIcon, IconifyJSON } from '@iconify/types'
import { convertParsedSVG, parseSVGContent } from '@iconify/utils/lib/svg/parse'
import { PART_RE } from '../core/shared.js'

export interface CustomCollection {
    /** Collection prefix, e.g. `my` for `my:logo`. */
    prefix: string
    /** Folder of `.svg` files, relative to the Vite root. */
    dir: string
    /** Read sub-folders too; `brand/logo.svg` becomes `brand-logo`. @default false */
    recursive?: boolean
}

/** Every `node_modules` folder from `root` up to the file system root. */
export function nodeModulesDirs(root: string): string[] {
    const dirs: string[] = []
    for (let dir = root; ; dir = dirname(dir)) {
        const nm = join(dir, 'node_modules')
        if (existsSync(nm)) dirs.push(nm)
        if (dirname(dir) === dir) break
    }
    return dirs
}

/** Absolute path of a collection's JSON: `@iconify-json/<prefix>`, else the full `@iconify/json`. */
export function findCollectionFile(prefix: string, root: string): string | null {
    for (const nm of nodeModulesDirs(root)) {
        const single = join(nm, '@iconify-json', prefix, 'icons.json')
        if (existsSync(single)) return single
        const full = join(nm, '@iconify', 'json', 'json', `${prefix}.json`)
        if (existsSync(full)) return full
    }
    return null
}

/** Installed collections: every `@iconify-json/*` package, or every set of `@iconify/json`. */
export function discoverCollections(root: string): { prefixes: string[]; fullPackage: boolean } {
    const found = new Set<string>()
    let fullPackage = false
    for (const nm of nodeModulesDirs(root)) {
        const scope = join(nm, '@iconify-json')
        if (existsSync(scope))
            for (const name of readdirSync(scope))
                if (PART_RE.test(name) && existsSync(join(scope, name, 'icons.json')))
                    found.add(name)
        const full = join(nm, '@iconify', 'json', 'json')
        if (existsSync(full)) {
            fullPackage = true
            for (const file of readdirSync(full))
                if (file.endsWith('.json')) found.add(file.slice(0, -5))
        }
    }
    return { prefixes: [...found].sort(), fullPackage }
}

/** Kebab-case name from a file path, as Iconify needs. */
export function normalizeIconName(path: string): string {
    return path
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
}

async function listSvg(dir: string, recursive: boolean): Promise<string[]> {
    const out: string[] = []
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name)
        if (entry.isDirectory() && recursive) out.push(...(await listSvg(p, recursive)))
        else if (entry.isFile() && entry.name.endsWith('.svg')) out.push(p)
    }
    return out.sort()
}

/** Read a folder of SVG files into an Iconify collection. */
export async function loadCustomCollection(
    collection: CustomCollection,
    root: string,
    warn: (msg: string) => void = console.warn
): Promise<IconifyJSON> {
    if (!PART_RE.test(collection.prefix))
        throw new Error(
            `[sv5ui-icon] custom collection prefix "${collection.prefix}" must be kebab-case`
        )
    const dir = join(root, collection.dir)
    const icons: Record<string, IconifyIcon> = {}
    for (const file of await listSvg(dir, !!collection.recursive)) {
        const rel = relative(dir, file)
        const { dir: sub, name: base } = parse(rel)
        const name = normalizeIconName(sub ? `${sub}-${base}` : base)
        if (!name) continue
        let svg = await readFile(file, 'utf8')
        const start = svg.indexOf('<svg')
        if (start > 0) svg = svg.slice(start)
        const parsed = parseSVGContent(svg)
        const data = parsed && convertParsedSVG(parsed)
        if (!data) {
            warn(`[sv5ui-icon] could not read ${rel} in custom collection "${collection.prefix}"`)
            continue
        }
        if (data.left === 0) delete data.left
        if (data.top === 0) delete data.top
        icons[name] = data
    }
    return { prefix: collection.prefix, icons }
}
