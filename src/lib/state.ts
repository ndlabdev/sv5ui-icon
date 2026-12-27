// Shared between the server handle and the component during SSR (dev warnings only).
export const state = { handle: false, warnedNoHandle: false }

export function warnIfNoHandle(): void {
    if (state.handle || state.warnedNoHandle) return
    state.warnedNoHandle = true
    console.warn(
        '[sv5ui-icon] The server handle is not installed, so icons are missing from the server HTML.\n' +
            "Add it to src/hooks.server.ts: export const handle = sequence(sv5uiIcon(), ...) from '@sv5ui/icon/server'"
    )
}
