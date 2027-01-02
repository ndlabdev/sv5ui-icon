import { expect, test, type Page } from '@playwright/test'
import { trackRequests } from './probe.js'

const withLayout = 'http://localhost:4174'
const withoutLayout = 'http://localhost:4175'
const dev = 'http://localhost:5175'

/** Icons of the page that have a drawing inside. */
const drawn = (page: Page) => page.locator('#icons svg:has(*)').count()

for (const [name, url, count] of [
    ['build', withLayout, 4],
    ['build without a root layout', withoutLayout, 1],
    ['dev', dev, 4]
] as const) {
    test.describe(name, () => {
        test('the browser asks nobody for icons and hydrates cleanly', async ({ page }) => {
            const messages: string[] = []
            page.on('pageerror', (e) => messages.push(e.message))
            page.on('console', (m) => /hydrat/i.test(m.text()) && messages.push(m.text()))
            const requests = trackRequests(page)
            await page.goto(url, { waitUntil: 'networkidle' })
            expect(await drawn(page)).toBe(count)
            expect(requests.iconify()).toEqual([])
            expect(messages).toEqual([])
        })

        test.describe('without JavaScript', () => {
            test.use({ javaScriptEnabled: false })
            test('the server HTML has every icon', async ({ page }) => {
                await page.goto(url)
                expect(await drawn(page)).toBe(count)
            })
        })
    })
}

test('an icon the layout registers itself wins over the bundle', async ({ page }) => {
    await page.goto(withLayout)
    await expect(page.locator('path[d="M2 2h20v20H2z"]')).toHaveCount(1)
    await expect(page.locator('path[d="M1 1h22v22H1z"]')).toHaveCount(1)
})

test('icons of a page opened later need no request', async ({ page }) => {
    const requests = trackRequests(page)
    await page.goto(withLayout, { waitUntil: 'networkidle' })
    await page.click('a[href="/later"]')
    await expect(page.locator('#icons svg:has(*)')).toHaveCount(1)
    expect(requests.iconify()).toEqual([])
})
