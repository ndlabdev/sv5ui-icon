import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { drawnIcons, frames, installProbe, trackRequests } from './probe.js'

for (const [path, count] of [
    ['/', 6],
    ['/svg', 4]
] as const) {
    test(`${path}: every icon is drawn in the first frame, with no icon requests`, async ({
        page
    }) => {
        await installProbe(page)
        const requests = trackRequests(page)
        await page.goto(path, { waitUntil: 'load' })
        await page.waitForTimeout(500)
        const f = await frames(page)
        expect(f[0].n).toBe(count)
        expect(f.every((x) => x.n === count)).toBe(true)
        expect(requests.icons()).toEqual([])
        expect(requests.iconify()).toEqual([])
    })
}

test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })
    for (const [path, count] of [
        ['/', 6],
        ['/svg', 4],
        ['/dyn/mdi:airplane', 2]
    ] as const) {
        test(`${path}: the server HTML alone shows every icon`, async ({ page }) => {
            await page.goto(path)
            expect(await drawnIcons(page)).toBe(count)
        })
    }
})

test('SVG mode: hydration keeps the markup the server wrote', async ({ page }) => {
    const errors: string[] = []
    page.on(
        'console',
        (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text())
    )
    await page.goto('/svg', { waitUntil: 'domcontentloaded' })
    const before = await page.locator('#icons').innerHTML()
    await page.waitForLoadState('networkidle')
    const after = await page.locator('#icons').innerHTML()
    expect(after).toBe(before)
    expect(errors).toEqual([])
})

test('options: size, colour, flip and rotate', async ({ page }) => {
    await page.goto('/')
    const [big, flipped, rotated, labelled] = await page.locator('#options > *').all()
    expect(
        await big.evaluate((e) => [getComputedStyle(e).width, getComputedStyle(e).color])
    ).toEqual(['32px', 'rgb(22, 163, 74)'])
    expect(await flipped.evaluate((e) => getComputedStyle(e).transform)).toBe(
        'matrix(-1, 0, 0, 1, 0, 0)'
    )
    expect(await rotated.evaluate((e) => getComputedStyle(e).transform)).toBe(
        'matrix(0, 1, -1, 0, 0, 0)'
    )
    expect(await labelled.getAttribute('role')).toBe('img')
})

test('client navigation to a dynamic name: one request to the app, none to Iconify', async ({
    page
}) => {
    await installProbe(page)
    const requests = trackRequests(page)
    await page.goto('/', { waitUntil: 'load' })
    await page.waitForTimeout(300)
    requests.clear()
    await page.click('#dyn')
    await page.waitForURL(/\/dyn\//)
    await expect.poll(() => drawnIcons(page)).toBe(2)
    expect(requests.icons()).toEqual([
        expect.stringMatching(/\/_sv5ui-icon\/mdi\.json\?icons=airplane$/)
    ])
    expect(requests.iconify()).toEqual([])
})

test('client navigation to a bundled name: drawn in the first frame, no request', async ({
    page
}) => {
    await installProbe(page)
    const requests = trackRequests(page)
    await page.goto('/svg', { waitUntil: 'load' })
    await page.waitForTimeout(300)
    requests.clear()
    await page.click('#dyn-bundled')
    await page.waitForURL(/\/dyn\//)
    await page.waitForTimeout(300)
    const first = (await frames(page)).find((x) => x.path.startsWith('/dyn/'))!
    expect(first.n).toBe(2)
    expect(requests.icons()).toEqual([])
})

test('prerendered pages carry the icon CSS and SVG in the HTML file', async () => {
    const html = readFileSync('build/prerendered/prerendered.html', 'utf8')
    expect(html).toContain('<style data-sv5ui-icon-css="lucide:house">')
    expect(html).toMatch(
        /<svg data-sv5ui-svg="logos:svelte-icon"[^>]*viewBox="0 0 256 308"[^>]*><path/
    )
})
