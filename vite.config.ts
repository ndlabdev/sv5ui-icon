import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vitest/config'
import { sv5uiIcon } from './src/lib/vite/index.js'

export default defineConfig({
    plugins: [
        sv5uiIcon({
            aliases: { close: 'lucide:x' },
            customCollections: [{ prefix: 'demo', dir: 'src/icons' }],
            // The playground shows this package on its own; e2e/sv5ui-app uses it with sv5ui
            sv5ui: false
        }),
        sveltekit()
    ],
    test: {
        include: ['src/**/*.test.ts'],
        environment: 'node'
    }
})
