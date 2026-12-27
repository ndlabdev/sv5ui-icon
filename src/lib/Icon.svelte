<script lang="ts" module>
    import type { HTMLAttributes, SVGAttributes } from 'svelte/elements'
    import type { IconMode } from './core/shared.js'

    type Common = {
        /** Iconify name, `prefix:name`, e.g. `lucide:house`, or an alias from the plugin options. */
        name: string
        /** `css` (default): a span drawn by CSS. `svg`: inline SVG, for icons you style or animate inside. */
        mode?: IconMode
        /** Font size of the icon; a number means pixels. The icon is 1em tall. Unset: follows the text. */
        size?: number | string
        /** Icon colour; one-colour icons use `currentColor`, so this sets `color`. */
        color?: string
        flipH?: boolean
        flipV?: boolean
        /** Quarter turns only; use a CSS class for other angles. */
        rotate?: 0 | 90 | 180 | 270
        class?: HTMLAttributes<HTMLElement>['class']
        style?: string
    }

    export type IconProps = Common &
        Omit<HTMLAttributes<HTMLSpanElement> & SVGAttributes<SVGSVGElement>, keyof Common>
</script>

<script lang="ts">
    import { BROWSER, DEV } from 'esm-env'
    import config from 'virtual:sv5ui-icon/config'
    import { CSS_ATTR, SVG_ATTR, iconClass, resolveName, splitName } from './core/shared.js'
    import { ensureCSS, fillSvg } from './client.js'
    import { warnIfNoHandle } from './state.js'

    let {
        name,
        mode,
        size,
        color,
        flipH = false,
        flipV = false,
        rotate = 0,
        class: className,
        style,
        ...rest
    }: IconProps = $props()

    const full = $derived(resolveName(name, config.aliases))
    const valid = $derived(splitName(full) !== null)
    const renderMode = $derived(mode ?? config.mode)

    const inlineStyle = $derived.by(() => {
        const parts: string[] = []
        if (size != null && size !== '')
            parts.push(`font-size:${typeof size === 'number' ? size + 'px' : size}`)
        if (color) parts.push(`color:${color}`)
        const transform: string[] = []
        if (rotate) transform.push(`rotate(${rotate}deg)`)
        if (flipH || flipV) transform.push(`scale(${flipH ? -1 : 1},${flipV ? -1 : 1})`)
        if (transform.length) parts.push(`transform:${transform.join(' ')}`)
        if (style) parts.push(style)
        return parts.length ? parts.join(';') : undefined
    })

    const labelled = $derived(!!(rest['aria-label'] || rest['aria-labelledby']))

    if (DEV && !BROWSER) warnIfNoHandle()
    if (DEV && BROWSER) {
        $effect(() => {
            if (!valid)
                console.warn(
                    `[sv5ui-icon] "${name}" is not a valid icon name, expected "prefix:name"`
                )
        })
    }

    /** Fills an SVG-mode icon on the client; reruns when the name changes. */
    function svgAttachment(node: SVGSVGElement) {
        if (valid) fillSvg(node, full)
    }

    if (BROWSER) {
        // Runs before the DOM update is painted, so bundled icons never show empty.
        $effect.pre(() => {
            if (renderMode === 'css' && valid) ensureCSS(full)
        })
    }
</script>

{#if renderMode === 'svg'}
    <svg
        {...{ [SVG_ATTR]: valid ? full : undefined }}
        xmlns="http://www.w3.org/2000/svg"
        class={['iconify', className]}
        style={inlineStyle}
        role={labelled ? 'img' : undefined}
        aria-hidden={labelled ? undefined : 'true'}
        {...rest}
        {@attach svgAttachment}
    ></svg>
{:else}
    <span
        {...{ [CSS_ATTR]: valid ? full : undefined }}
        class={['iconify', valid && iconClass(full, config), className]}
        style={inlineStyle}
        role={labelled ? 'img' : undefined}
        aria-hidden={labelled ? undefined : 'true'}
        {...rest}
    ></span>
{/if}
