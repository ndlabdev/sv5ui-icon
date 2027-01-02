import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nodeModulesDirs } from './collections.js'

/** First sv5ui version that exports `registerIcons`. */
const MIN_SV5UI = [2, 13]

const readJson = (file: string) =>
    existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined

/** Whether the app itself lists sv5ui, not just a package next to it in a monorepo. */
export function usesSv5ui(root: string): boolean {
    const pkg = readJson(join(root, 'package.json'))
    return ['dependencies', 'devDependencies', 'peerDependencies'].some((k) => pkg?.[k]?.sv5ui)
}

/** The installed sv5ui version when it is too old to register icons. */
export function outdatedSv5ui(root: string): string | undefined {
    for (const dir of nodeModulesDirs(root)) {
        const version: string | undefined = readJson(join(dir, 'sv5ui/package.json'))?.version
        if (!version) continue
        const [major, minor] = version.split('.').map(Number)
        const supported = major > MIN_SV5UI[0] || (major === MIN_SV5UI[0] && minor >= MIN_SV5UI[1])
        return supported ? undefined : version
    }
}

const APP_LAYOUT = /[\\/]\+layout(?:@[^\\/]*)?\.svelte$/
/** SvelteKit renders this one when the app has no root layout. */
const DEFAULT_LAYOUT =
    /[\\/]@sveltejs[\\/]kit[\\/]src[\\/]runtime[\\/]components[\\/](?:svelte-\d+[\\/])?layout\.svelte$/

/**
 * Whether this module is a layout. Every page has at least one, and the root layout is always
 * among them, so the routes folder does not have to be known.
 */
export function isLayout(id: string): boolean {
    return DEFAULT_LAYOUT.test(id) || (APP_LAYOUT.test(id) && !/[\\/]node_modules[\\/]/.test(id))
}

const BLOCKS = /<!--[\s\S]*?-->|<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>[\s\S]*?<\/script\s*>/g

function isModuleScript(attributes: string): boolean {
    if (/\bcontext\s*=\s*["']?module\b/.test(attributes)) return true
    return /(?:^|\s)module(?:\s|$)/.test(attributes.replace(/=\s*(?:"[^"]*"|'[^']*'|\S+)/g, ' '))
}

/** Add an import to the module script of a component. Keeps every line where it was. */
export function addModuleImport(code: string, source: string): string {
    const statement = `import ${JSON.stringify(source)};`
    for (const match of code.matchAll(BLOCKS)) {
        if (match[1] === undefined || !isModuleScript(match[1])) continue
        const at = match.index + '<script'.length + match[1].length + 1
        return code.slice(0, at) + statement + code.slice(at)
    }
    return `<script module>${statement}</script>${code}`
}
