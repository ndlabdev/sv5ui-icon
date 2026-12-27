import type { Page } from '@playwright/test'

/**
 * Before any page script: every animation frame, count the icons in #icons that are drawn
 * (an SVG with shapes, or a span with a mask or background image).
 */
export async function installProbe(page: Page) {
    await page.addInitScript(() => {
        const w = window as unknown as { __frames: { t: number; n: number; path: string }[] }
        w.__frames = []
        const drawn = (el: Element) => {
            const r = el.getBoundingClientRect()
            if (!r.width || !r.height) return false
            if (el.tagName.toLowerCase() === 'svg')
                return !!el.querySelector('path,circle,rect,g,polygon,line')
            const cs = getComputedStyle(el)
            return (
                cs.maskImage !== 'none' ||
                cs.webkitMaskImage !== 'none' ||
                cs.backgroundImage !== 'none'
            )
        }
        const tick = (t: number) => {
            const box = document.getElementById('icons')
            if (box) {
                const n = [...box.children].filter(drawn).length
                const last = w.__frames.at(-1)
                if (!last || last.n !== n || last.path !== location.pathname)
                    w.__frames.push({ t: Math.round(t), n, path: location.pathname })
            }
            requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
    })
}

export const frames = (page: Page) =>
    page.evaluate(
        () => (window as unknown as { __frames: { t: number; n: number; path: string }[] }).__frames
    )

export async function drawnIcons(page: Page): Promise<number> {
    return page.$$eval(
        '#icons > *',
        (els) =>
            els.filter((el) => {
                const r = el.getBoundingClientRect()
                if (!r.width || !r.height) return false
                if (el.tagName.toLowerCase() === 'svg')
                    return !!el.querySelector('path,circle,rect,g,polygon,line')
                const cs = getComputedStyle(el)
                return cs.maskImage !== 'none' || cs.backgroundImage !== 'none'
            }).length
    )
}

export function trackRequests(page: Page) {
    const urls: string[] = []
    page.on('request', (r) => urls.push(r.url()))
    return {
        icons: () => urls.filter((u) => u.includes('/_sv5ui-icon/')),
        iconify: () => urls.filter((u) => /iconify\.design/.test(u)),
        clear: () => (urls.length = 0)
    }
}
