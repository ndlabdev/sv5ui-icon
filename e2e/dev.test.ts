import { expect, test } from '@playwright/test'
import { drawnIcons } from './probe.js'

// In dev, Svelte reports hydration problems in the console.
for (const path of ['/', '/svg', '/dyn/mdi:airplane']) {
    test(`dev ${path}: hydrates with no warnings and every icon drawn`, async ({ page }) => {
        const messages: string[] = []
        page.on(
            'console',
            (m) => (m.type() === 'error' || m.type() === 'warning') && messages.push(m.text())
        )
        await page.goto(path, { waitUntil: 'networkidle' })
        await page.waitForTimeout(500)
        expect(messages.filter((m) => !m.includes('[vite]'))).toEqual([])
        expect(await drawnIcons(page)).toBeGreaterThan(0)
        expect(await page.locator('#icons > *').count()).toBe(await drawnIcons(page))
    })
}
