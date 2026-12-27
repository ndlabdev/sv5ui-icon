import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { allowStyleInMeta, allowStylesInHeaders, styleHash } from './csp.js'

const CSS = ':where(.i-lucide\\:house){width:1em}'
const HASH = `'sha256-${createHash('sha256').update(CSS).digest('base64')}'`

async function header(policy: string, name = 'content-security-policy') {
    const headers = new Headers({ [name]: policy })
    await allowStylesInHeaders(headers, [CSS])
    return headers.get(name)
}

describe('CSP', () => {
    it('hashes the text of a style', async () => {
        expect(await styleHash(CSS)).toBe(HASH)
    })

    it('adds the hash to style-src and keeps the other directives', async () => {
        expect(await header("default-src 'self'; style-src 'self'; script-src 'self'")).toBe(
            `default-src 'self'; style-src 'self' ${HASH}; script-src 'self'`
        )
    })

    it('uses style-src-elem when there is one', async () => {
        expect(await header("style-src 'self'; style-src-elem 'self'")).toBe(
            `style-src 'self'; style-src-elem 'self' ${HASH}`
        )
    })

    it('adds a style-src when only default-src restricts styles', async () => {
        expect(await header("default-src 'self'")).toBe(
            `default-src 'self'; style-src 'self' ${HASH}`
        )
    })

    it("replaces 'none'", async () => {
        expect(await header("style-src 'none'")).toBe(`style-src ${HASH}`)
    })

    it("does not switch 'unsafe-inline' off", async () => {
        const policy = "style-src 'self' 'unsafe-inline'"
        expect(await header(policy)).toBe(policy)
    })

    it('leaves a policy without style rules alone', async () => {
        expect(await header("script-src 'self'")).toBe("script-src 'self'")
    })

    it('covers the report-only header', async () => {
        const name = 'content-security-policy-report-only'
        expect(await header("style-src 'self'", name)).toBe(`style-src 'self' ${HASH}`)
    })

    it('adds no header to a response that has none', async () => {
        const headers = new Headers()
        await allowStylesInHeaders(headers, [CSS])
        expect([...headers]).toEqual([])
    })

    it('updates the meta tag of a prerendered page', async () => {
        const html = `<head><meta http-equiv="content-security-policy" content="style-src 'self'"></head>`
        expect(await allowStyleInMeta(html, CSS)).toBe(
            `<head><meta http-equiv="content-security-policy" content="style-src 'self' ${HASH}"></head>`
        )
    })
})
