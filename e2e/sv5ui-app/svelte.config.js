import adapter from '@sveltejs/adapter-node'

const routes = process.env.ROUTES ?? 'routes'
const name = process.env.APP ?? routes

/** @type {import('@sveltejs/kit').Config} */
export default {
    kit: {
        adapter: adapter({ out: `build/${name}` }),
        files: { routes: `src/${routes}` },
        outDir: `.svelte-kit/${name}`
    }
}
