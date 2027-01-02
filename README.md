# @sv5ui/icon

Iconify icons for Svelte 5 and SvelteKit that are already in the server HTML.
No empty space while the page loads, and no requests to `api.iconify.design`.

It works like the CSS mode of [@nuxt/icon](https://github.com/nuxt/icon), adapted to SvelteKit:

- `<Icon name="lucide:house" />` renders `<span class="iconify i-lucide:house">`.
- A SvelteKit `handle` reads the rendered HTML and puts the CSS of exactly those icons into `<head>`.
  The browser draws every icon with the first paint, even with JavaScript off.
- Server and client render the same `<span>`, so hydration has nothing to fix.
- Icons that only appear later (client navigation, a name built at runtime) come from a bundle
  made at build time, or from one small request to your own app.

## Install

```bash
pnpm add @sv5ui/icon
# one package per icon set you use
pnpm add -D @iconify-json/lucide @iconify-json/mdi
```

## Set up

Two lines: a Vite plugin and a server `handle`. SvelteKit libraries cannot add hooks or routes by
themselves, so both are needed.

With sv5ui you only need the plugin: see [With sv5ui](#with-sv5ui).

```ts
// vite.config.ts
import { sveltekit } from '@sveltejs/kit/vite'
import { sv5uiIcon } from '@sv5ui/icon/vite'
import { defineConfig } from 'vite'

export default defineConfig({
    plugins: [sv5uiIcon(), sveltekit()]
})
```

```ts
// src/hooks.server.ts
import { sequence } from '@sveltejs/kit/hooks'
import { sv5uiIcon } from '@sv5ui/icon/server'

export const handle = sequence(sv5uiIcon(), yourHandle)
// or, with no handle of your own: export const handle = sv5uiIcon()
```

## Use

```svelte
<script lang="ts">
    import { Icon } from '@sv5ui/icon'
</script>

<Icon name="lucide:house" />
<Icon name="mdi:account-circle" size={20} class="text-primary" />
<Icon name="logos:svelte-icon" />
<Icon name="lucide:loader-circle" class="animate-spin" />
<Icon name="lucide:arrow-right" flipH />
<Icon name="lucide:bell" aria-label="Notifications" />
<Icon name="lucide:chart-line" mode="svg" />
```

| Prop                            | Type                    | Default        | Notes                                                                                               |
| ------------------------------- | ----------------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| `name`                          | `string`                | required       | `prefix:name` from [Iconify](https://icon-sets.iconify.design/), or an alias                        |
| `mode`                          | `'css' \| 'svg'`        | plugin `mode`  | See below                                                                                           |
| `size`                          | `number \| string`      | follows text   | Sets `font-size`; the icon is `1em` tall. A number means pixels                                     |
| `color`                         | `string`                | `currentColor` | One-colour icons follow `color`; multicolour icons keep their colours                               |
| `flipH`, `flipV`                | `boolean`               | `false`        |                                                                                                     |
| `rotate`                        | `0 \| 90 \| 180 \| 270` | `0`            | Use a CSS class for other angles                                                                    |
| `class`, `style`, `aria-*`, ... |                         |                | Passed to the element. With `aria-label` the icon gets `role="img"`, otherwise `aria-hidden="true"` |

### CSS mode and SVG mode

- **CSS (default):** a `<span>` whose shape comes from CSS (`mask-image` for one-colour icons,
  `background-image` for multicolour ones). Smallest HTML, one rule per icon per page. You cannot
  style or animate the paths inside.
- **SVG:** an inline `<svg>`. The server writes its `viewBox` and paths into the HTML, and the
  browser keeps them when it hydrates. Use it when you style or animate the inside of an icon.

## With sv5ui

Building with [sv5ui](https://sv5ui.vercel.app) 2.13 or later? Install the icon sets you use and add
the Vite plugin, as above. That is all: no `handle`, and you keep using the `Icon`
and the icon props of sv5ui.

Every icon named in your source, such as `<Button leadingIcon="lucide:save" />`, is then in the server
HTML and needs no request. The icons sv5ui uses itself are already part of sv5ui.

- The plugin does this when your `package.json` lists `sv5ui`. It adds one import to your layouts that
  passes the icon data to the `registerIcons` of sv5ui, on the server and in the browser.
- Icons you register yourself in the root layout still work, and win over an icon with the same name.
- Install one `@iconify-json/<set>` package per icon set, as a dev dependency. Without it the icons of
  that set still show, but late. The plugin warns when your source uses a set that is not installed.
- A name the scan cannot see, for example one from a database, still loads from the Iconify API after
  hydration. List the ones you know in `icons`. For names you cannot list, render that icon with the
  `Icon` of this package and add the `handle`.

To register the icons yourself, set `sv5ui: false` and pass `icons` from
`virtual:sv5ui-icon/client-bundle` to `registerIcons`, in a `<script module>` of the root layout. For its
types, add `/// <reference types="@sv5ui/icon/virtual" />` to `src/app.d.ts`.

## Options

All options go to the Vite plugin; the component and the handle read them from there.

| Option               | Default                            | What it does                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`               | `'css'`                            | Default render mode                                                                                                                                                                                                                                      |
| `aliases`            | `{}`                               | Other names, e.g. `{ close: 'lucide:x' }`                                                                                                                                                                                                                |
| `icons`              | `[]`                               | Icons always in the browser bundle. The build fails if one does not exist                                                                                                                                                                                |
| `scan`               | `true`                             | Find literal names like `"lucide:house"` in `src` (`.svelte .ts .js .md .svx`, not test files) and bundle them for the browser. Object form: `{ dirs, extensions, ignoreCollections, exclude }`                                                          |
| `sizeLimitKb`        | `256`                              | Max size of that browser bundle, KB uncompressed. The build fails above it and warns above 75%. `0` turns the check off. Most icons are 0.2–1 KB; logos can be several KB                                                                                |
| `serverBundle`       | `'auto'`                           | `'local'`: installed `@iconify-json/*`, one lazy chunk per set. `'remote'`: fetched at runtime from jsDelivr, for edge runtimes. `{ remote: 'unpkg' \| 'github-raw' \| (prefix) => url }`. `'auto'`: remote when the app depends on a Cloudflare adapter |
| `collections`        | every installed set                | Limit the sets the server can serve                                                                                                                                                                                                                      |
| `customCollections`  | `[]`                               | `[{ prefix: 'my', dir: 'src/icons', recursive?: true }]`: a folder of SVG files becomes `my:file-name`                                                                                                                                                   |
| `sv5ui`              | on when `package.json` lists sv5ui | Hand the icons to sv5ui for you. `false` turns it off, `true` turns it on when sv5ui is not in the `package.json` of the app                                                                                                                             |
| `fallbackToApi`      | `true`                             | When a set is not installed, ask the Iconify API (`'server-only'`, `'client-only'` or `false`)                                                                                                                                                           |
| `iconifyApiEndpoint` | `'https://api.iconify.design'`     |                                                                                                                                                                                                                                                          |
| `fetchTimeout`       | `1500`                             | How long the server waits for the Iconify API while rendering (ms)                                                                                                                                                                                       |
| `classPrefix`        | `'i-'`                             | Class of CSS-mode icons: `i-lucide:house`                                                                                                                                                                                                                |
| `cssWherePseudo`     | `true`                             | Wrap rules in `:where()` so any class of yours wins                                                                                                                                                                                                      |
| `cssLayer`           | none                               | Put icon rules in this cascade layer                                                                                                                                                                                                                     |
| `endpoint`           | `'/_sv5ui-icon'`                   | Path of the icon endpoint (the base path is added for you)                                                                                                                                                                                               |

`sv5uiIcon()` from `@sv5ui/icon/server` takes `{ preload?: string[]; maxIconsPerRequest?: number }`.
`preload: ['lucide']` loads a set when the server starts, so the first request does not wait for it.

## How an icon gets to the screen

1. The page renders on the server. Each CSS-mode icon is a `<span data-sv5ui-icon="lucide:house">`;
   each SVG-mode icon an empty `<svg data-sv5ui-svg="...">`.
2. The `handle` (through `transformPageChunk`) finds those names, loads their sets once, writes one
   `<style>` into `<head>` and fills the SVGs. Prerendered pages get the same.
3. In the browser, icons from the server are left alone. A new icon is drawn from the build-time
   bundle before paint when it is there, otherwise from one request per icon set to
   `<base>/_sv5ui-icon/<prefix>.json?icons=a,b`. That endpoint answers in the Iconify API format and
   is cached for a week.

## Differences from @nuxt/icon

- Svelte 5 renders on the server synchronously, so a component cannot wait for icon data the way
  Nuxt's `onServerPrefetch` does. @sv5ui/icon renders first and adds the CSS to the HTML afterwards.
  The result in the browser is the same.
- You add the `handle` yourself; Nuxt modules can add routes and plugins on their own.
- The endpoint is served by the same `handle`, under your base path.
- The browser bundle holds icon data, not ready CSS, and the client builds the rule (about 2.5 KB gzip of
  Iconify code).

## Limits

- An icon whose name only appears at runtime and is not in the bundle costs one request the first
  time it shows up on the client. Use `icons` for names you know.
- CSS-mode icons are flat images: no per-path colours or animation. Use `mode="svg"` for that.
- Two SVG-mode copies of the same icon share element ids (gradients, masks). Icons without ids, which
  is most of them, are not affected.
- With a strict CSP, the `handle` allows its own `<style>` by hash. You still need `img-src data:` for
  CSS-mode icons. The `size`, `color`, `rotate` and flip props write a `style` attribute, which
  `style-src 'self'` blocks: use classes instead, or allow it with `style-src-attr 'unsafe-inline'`.
  A `<style>` in a later chunk of a streamed page is not covered.
- With `ssr = false` pages, icons are drawn on the client from the bundle or the endpoint.

## Development

```bash
pnpm install
pnpm dev          # playground in src/routes
pnpm test         # unit tests (vitest)
pnpm test:e2e     # real browser tests (Playwright); CHROMIUM_PATH=/path/to/chrome to use your own
pnpm check
pnpm build        # playground + svelte-package + publint
```

## License

MIT
