import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'
import { sv5uiIcon } from '../../src/lib/vite/index.js'

export default defineConfig({ plugins: [sv5uiIcon(), sveltekit()] })
