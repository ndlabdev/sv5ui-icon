const HEADERS = ['content-security-policy', 'content-security-policy-report-only']
const META_RE = /(<meta\s+http-equiv="content-security-policy"\s+content=")([^"]*)("\s*\/?>)/gi

/** CSP source that allows one inline `<style>` with exactly this text. */
export async function styleHash(css: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(css))
    return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`
}

function allowInPolicy(policy: string, hashes: string[]): string {
    const directives = policy
        .split(';')
        .map((d) => d.trim())
        .filter(Boolean)
    const find = (name: string) =>
        directives.findIndex((d) => d.split(/\s+/)[0].toLowerCase() === name)
    const index = [find('style-src-elem'), find('style-src'), find('default-src')].find(
        (i) => i !== -1
    )
    if (index === undefined) return policy

    const [name, ...sources] = directives[index].split(/\s+/)
    const strict = sources.some((s) => /^'(nonce|sha(256|384|512))-/i.test(s))
    // A hash would switch 'unsafe-inline' off for the app's own inline styles.
    if (!strict && sources.some((s) => s.toLowerCase() === "'unsafe-inline'")) return policy

    const kept = sources.filter((s) => s.toLowerCase() !== "'none'")
    const allowed = [...new Set([...kept, ...hashes])].join(' ')
    if (name.toLowerCase() === 'default-src') directives.push(`style-src ${allowed}`)
    else directives[index] = `${name} ${allowed}`
    return directives.join('; ')
}

/** Allow the icon `<style>` tags in the CSP headers SvelteKit wrote for this page. */
export async function allowStylesInHeaders(headers: Headers, styles: string[]): Promise<void> {
    const present = HEADERS.filter((h) => headers.has(h))
    if (!styles.length || !present.length) return
    const hashes = await Promise.all(styles.map(styleHash))
    for (const h of present) headers.set(h, allowInPolicy(headers.get(h)!, hashes))
}

/** The same for prerendered pages, which carry their CSP in a `<meta>` tag. */
export async function allowStyleInMeta(html: string, css: string): Promise<string> {
    if (html.search(META_RE) === -1) return html
    const hash = await styleHash(css)
    return html.replace(
        META_RE,
        (_, open: string, policy: string, close: string) =>
            open + allowInPolicy(policy, [hash]) + close
    )
}
