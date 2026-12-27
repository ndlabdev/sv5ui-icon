import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vitest/config'
import { sv5uiIcon } from './src/lib/vite/index.js'

export default defineConfig({
    plugins: [
        sv5uiIcon({
            aliases: { close: 'lucide:x' },
            customCollections: [{ prefix: 'demo', dir: 'src/icons' }]
        }),
        sveltekit()
    ],
    test: {
        include: ['src/**/*.test.ts'],
        environment: 'node'
    }
})
