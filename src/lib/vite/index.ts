import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import type { IconifyIcon, IconifyJSON } from '@iconify/types'
import { getIconData } from '@iconify/utils/lib/icon-set/get-icon'
import { defaultConfig, splitName, type IconRuntimeConfig } from '../core/shared.js'
import {
    discoverCollections,
    findCollectionFile,
    loadCustomCollection,
    type CustomCollection
} from './collections.js'
import { addModuleImport, isLayout, outdatedSv5ui, usesSv5ui } from './register.js'
import {
    collectUse,
    extractIconNames,
    isScanned,
    scanDirs,
    scanRegex,
    type CollectionUse,
    type ScanOptions
} from './scan.js'

export type { CustomCollection, ScanOptions }

export type RemoteSource = 'jsdelivr' | 'unpkg' | 'github-raw' | ((prefix: string) => string)

export interface Sv5uiIconOptions extends Partial<IconRuntimeConfig> {
    /** Icons always bundled for the browser, `prefix:name`. The build fails if one is missing. */
    icons?: string[]
    /** Find literal icon names in your source files and bundle them for the browser. @default true */
    scan?: boolean | ScanOptions
    /** Max size of the browser icon bundle, KB uncompressed; 0 turns the check off. @default 256 */
    sizeLimitKb?: number
    /**
     * Where the server reads icon sets.
     * - `local`: installed `@iconify-json/*` packages, each a lazy chunk of the server build.
     * - `remote`: fetched at runtime from a CDN, for edge runtimes with small bundle limits.
     * - `auto` (default): `remote` when the app uses a Cloudflare adapter, else `local`.
     */
    serverBundle?: 'auto' | 'local' | 'remote' | { remote: RemoteSource }
    /** Limit the server to these collections. Default: every installed collection. */
    collections?: string[]
    /** Your own SVG folders as collections. Every icon in them goes into the browser bundle too. */
    customCollections?: CustomCollection[]
    /**
     * Register the browser bundle with sv5ui, so its `Icon` and icon props have the data on the
     * server and in the browser. `false` leaves it to you.
     * @default true when the app's package.json lists sv5ui
     */
    sv5ui?: boolean
}

const IDS = {
    config: 'virtual:sv5ui-icon/config',
    client: 'virtual:sv5ui-icon/client-bundle',
    server: 'virtual:sv5ui-icon/server-collections',
    register: 'virtual:sv5ui-icon/register'
} as const

function remoteUrl(source: RemoteSource, prefix: string): string {
    if (typeof source === 'function') return source(prefix)
    switch (source) {
        case 'jsdelivr':
            return `https://cdn.jsdelivr.net/npm/@iconify-json/${prefix}/icons.json`
        case 'unpkg':
            return `https://unpkg.com/@iconify-json/${prefix}/icons.json`
        case 'github-raw':
            return `https://raw.githubusercontent.com/iconify/icon-sets/master/json/${prefix}.json`
    }
}

function usesCloudflare(root: string): boolean {
    const file = join(root, 'package.json')
    if (!existsSync(file)) return false
    const pkg = JSON.parse(readFileSync(file, 'utf8'))
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    return Object.keys(deps).some((d) => d.startsWith('@sveltejs/adapter-cloudflare'))
}

/** `<root> <prefix>` already reported: one build loads the plugin and the bundle several times. */
const reported = new Set<string>()

function installCommand(prefix: string): string {
    const manager = (process.env.npm_config_user_agent ?? '').split('/')[0]
    const add = ['pnpm', 'yarn', 'bun'].includes(manager) ? `${manager} add` : 'npm install'
    return `${add} -D @iconify-json/${prefix}`
}

/** Vite plugin for @sv5ui/icon. Put it before `sveltekit()`. */
export function sv5uiIcon(options: Sv5uiIconOptions = {}): Plugin {
    const {
        icons: userIcons = [],
        scan = true,
        sizeLimitKb = 256,
        serverBundle = 'auto',
        collections: onlyCollections,
        customCollections: customOptions = [],
        sv5ui,
        ...runtime
    } = options

    const runtimeConfig: IconRuntimeConfig = { ...defaultConfig, ...runtime }
    for (const [alias, target] of Object.entries(runtimeConfig.aliases))
        if (!splitName(target))
            throw new Error(
                `[sv5ui-icon] alias "${alias}" points to "${target}", which is not "prefix:name"`
            )

    let root = process.cwd()
    let vite: ResolvedConfig | undefined
    let installed: string[] = []
    let remote: RemoteSource | false = false
    let register = false
    let custom: Promise<IconifyJSON[]> | undefined

    const scanOptions: ScanOptions = typeof scan === 'object' ? scan : {}
    /** Names found by the last scan; undefined until the bundle is first loaded. */
    let scannedNames: Set<string> | undefined
    /** Collections the app defines itself, in any file. */
    const ownPrefixes = new Set<string>()

    const knownPrefixes = async () =>
        new Set([...serverPrefixes(), ...(await loadCustom()).map((c) => c.prefix)])

    const loadCustom = () =>
        (custom ||= Promise.all(
            customOptions.map((c) => loadCustomCollection(c, root, (m) => vite?.logger.warn(m)))
        ))

    const serverPrefixes = () => {
        const base = onlyCollections ?? installed
        return [...new Set(base)].filter((p) => !customOptions.some((c) => c.prefix === p)).sort()
    }

    const collectionData = new Map<string, Promise<IconifyJSON | null>>()
    function collectionForBundle(prefix: string): Promise<IconifyJSON | null> {
        let p = collectionData.get(prefix)
        if (!p) {
            p = (async () => {
                const own = (await loadCustom()).find((c) => c.prefix === prefix)
                if (own) return own
                const file = findCollectionFile(prefix, root)
                if (file) return JSON.parse(await readFile(file, 'utf8')) as IconifyJSON
                if (remote) {
                    const res = await fetch(remoteUrl(remote, prefix)).catch(() => null)
                    return res?.ok ? ((await res.json()) as IconifyJSON) : null
                }
                return null
            })()
            collectionData.set(prefix, p)
        }
        return p
    }

    function warnNotInstalled(use: CollectionUse): void {
        for (const [prefix, name] of use.used) {
            const key = `${root} ${prefix}`
            if (
                reported.has(key) ||
                use.own.has(prefix) ||
                scanOptions.ignoreCollections?.includes(prefix) ||
                customOptions.some((c) => c.prefix === prefix) ||
                (remote && onlyCollections?.includes(prefix)) ||
                findCollectionFile(prefix, root)
            )
                continue
            reported.add(key)
            vite?.logger.warn(
                `[sv5ui-icon] "${name}" is used in your source, but @iconify-json/${prefix} is not installed, ` +
                    `so its icons show late. Run: ${installCommand(prefix)}`
            )
        }
    }

    async function clientBundleCode(ctx: {
        error(msg: string): never
        warn(msg: string): void
    }): Promise<string> {
        const customSets = await loadCustom()
        const use: CollectionUse = { used: new Map(), own: ownPrefixes }
        const scanned = scan
            ? await scanDirs(root, await knownPrefixes(), scanOptions, use)
            : new Set<string>()
        scannedNames = scanned
        warnNotInstalled(use)
        const wanted = new Set([
            ...userIcons.map((n) => n.replace(/^i-/, '')),
            ...Object.values(runtimeConfig.aliases),
            ...scanned
        ])
        const icons: Record<string, IconifyIcon> = {}
        for (const full of [...wanted].sort()) {
            const parts = splitName(full)
            const data = parts && (await collectionForBundle(parts[0]))
            const icon = parts && data && getIconData(data, parts[1])
            if (icon) icons[full] = icon
            else if (userIcons.includes(full))
                ctx.error(`[sv5ui-icon] icon "${full}" was not found in the installed collections`)
            // Scanned names that do not resolve are false positives; they load at runtime if ever used.
        }
        for (const set of customSets)
            for (const name of [...Object.keys(set.icons), ...Object.keys(set.aliases ?? {})]) {
                const icon = getIconData(set, name)
                if (icon) icons[`${set.prefix}:${name}`] = icon
            }
        const code = `export const icons = ${JSON.stringify(icons)}`
        const kb = Buffer.byteLength(code) / 1024
        if (sizeLimitKb > 0 && kb > sizeLimitKb)
            ctx.error(
                `[sv5ui-icon] browser icon bundle is ${kb.toFixed(1)}KB, over sizeLimitKb (${sizeLimitKb}KB). ` +
                    'Bundle fewer icons or raise sizeLimitKb.'
            )
        if (sizeLimitKb > 0 && kb > sizeLimitKb * 0.75)
            ctx.warn(
                `[sv5ui-icon] browser icon bundle is ${kb.toFixed(1)}KB, close to sizeLimitKb (${sizeLimitKb}KB)`
            )
        vite?.logger.info(
            `[sv5ui-icon] browser bundle: ${Object.keys(icons).length} icons, ${kb.toFixed(1)}KB`
        )
        return code
    }

    function reload(s: ViteDevServer): void {
        for (const id of Object.values(IDS)) {
            const mod = s.moduleGraph.getModuleById('\0' + id)
            if (mod) s.moduleGraph.invalidateModule(mod)
        }
        s.ws.send({ type: 'full-reload' })
    }

    /** Dev: rebuild the bundle when a source file starts to use an icon that is not in it. */
    async function onSourceChange(s: ViteDevServer, file: string): Promise<void> {
        if (!scan || !scannedNames || !isScanned(file, root, scanOptions)) return
        const re = scanRegex(await knownPrefixes(), scanOptions)
        const code = await readFile(file, 'utf8').catch(() => '')
        warnNotInstalled(collectUse(code, { used: new Map(), own: ownPrefixes }))
        if (!re || ![...extractIconNames(code, re)].some((n) => !scannedNames!.has(n))) return
        scannedNames = undefined
        reload(s)
    }

    async function serverCollectionsCode(): Promise<string> {
        const lines: string[] = []
        for (const prefix of serverPrefixes()) {
            if (remote) {
                lines.push(
                    `  ${JSON.stringify(prefix)}: fromUrl(${JSON.stringify(remoteUrl(remote, prefix))}),`
                )
                continue
            }
            const file = findCollectionFile(prefix, root)
            if (file)
                lines.push(
                    `  ${JSON.stringify(prefix)}: () => import(${JSON.stringify(file)}).then((m) => m.default),`
                )
        }
        for (const set of await loadCustom())
            lines.push(
                `  ${JSON.stringify(set.prefix)}: () => Promise.resolve(${JSON.stringify(set)}),`
            )
        return [
            'function fromUrl(url) {',
            '  let cache',
            '  return () => (cache ||= fetch(url).then((r) => { if (!r.ok) throw new Error(url + " " + r.status); return r.json() }).catch((e) => { cache = undefined; throw e }))',
            '}',
            'export const collections = {',
            ...lines,
            '}'
        ].join('\n')
    }

    return {
        name: 'sv5ui-icon',
        enforce: 'pre',
        config() {
            return {
                // The runtime imports virtual modules, which only Vite can resolve:
                // keep the package out of dependency pre-bundling and out of SSR externals.
                optimizeDeps: { exclude: ['@sv5ui/icon'] },
                ssr: { noExternal: ['@sv5ui/icon', /^@iconify-json\//, '@iconify/json'] }
            }
        },
        configResolved(config) {
            vite = config
            root = config.root
            const found = discoverCollections(root)
            installed = found.prefixes
            if (found.fullPackage && !onlyCollections)
                config.logger.warn(
                    '[sv5ui-icon] @iconify/json is installed, so every icon set is in the server build. Set `collections` to the ones you use.'
                )
            register = sv5ui ?? usesSv5ui(root)
            const outdated = register && outdatedSv5ui(root)
            if (outdated) {
                register = false
                config.logger.warn(
                    `[sv5ui-icon] sv5ui ${outdated} cannot register icons, so they show late. Update sv5ui to 2.13 or later.`
                )
            }
            const mode = typeof serverBundle === 'object' ? 'remote' : serverBundle
            const isRemote =
                mode === 'remote' ||
                (mode === 'auto' && config.command === 'build' && usesCloudflare(root))
            remote = isRemote
                ? typeof serverBundle === 'object'
                    ? serverBundle.remote
                    : 'jsdelivr'
                : false
            if (isRemote && !onlyCollections && !installed.length)
                config.logger.warn(
                    '[sv5ui-icon] remote server bundle with no installed collections: set `collections`.'
                )
        },
        configureServer(s) {
            const onSource = (file: string) => void onSourceChange(s, file)
            s.watcher.on('add', onSource).on('change', onSource)

            const dirs = customOptions.map((c) => resolve(root, c.dir))
            if (!dirs.length) return
            s.watcher.add(dirs)
            const onChange = (file: string) => {
                if (!dirs.some((d) => file.startsWith(d)) || !file.endsWith('.svg')) return
                custom = undefined
                collectionData.clear()
                reload(s)
            }
            s.watcher.on('add', onChange).on('change', onChange).on('unlink', onChange)
        },
        resolveId(id) {
            if (Object.values<string>(IDS).includes(id)) return '\0' + id
        },
        async load(id) {
            if (id === '\0' + IDS.config) return `export default ${JSON.stringify(runtimeConfig)}`
            if (id === '\0' + IDS.client) return clientBundleCode(this)
            if (id === '\0' + IDS.server) return serverCollectionsCode()
            if (id === '\0' + IDS.register)
                return [
                    "import { registerIcons } from 'sv5ui'",
                    `import { icons } from '${IDS.client}'`,
                    'registerIcons(icons)'
                ].join('\n')
        },
        transform(code, id) {
            if (register && isLayout(id))
                return { code: addModuleImport(code, IDS.register), map: null }
        }
    }
}

export default sv5uiIcon
