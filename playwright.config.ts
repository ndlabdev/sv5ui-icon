import { defineConfig } from '@playwright/test'

// CHROMIUM_PATH lets the tests run with a Chromium you already have (e.g. in CI images
// without Playwright's own download). Otherwise run `npx playwright install chromium`.
const executablePath = process.env.CHROMIUM_PATH
const launchOptions = executablePath
    ? {
          executablePath,
          args: [
              '--no-sandbox',
              '--no-zygote',
              '--disable-setuid-sandbox',
              '--use-angle=swiftshader'
          ]
      }
    : {}

export default defineConfig({
    testDir: 'e2e',
    fullyParallel: false,
    workers: 1,
    use: { launchOptions },
    projects: [
        { name: 'build', testIgnore: /dev\.test\.ts/, use: { baseURL: 'http://localhost:4173' } },
        { name: 'dev', testMatch: /dev\.test\.ts/, use: { baseURL: 'http://localhost:5174' } }
    ],
    webServer: [
        {
            command: 'vite build && PORT=4173 node build',
            port: 4173,
            reuseExistingServer: false,
            timeout: 120_000
        },
        {
            command: 'vite dev --port 5174 --strictPort',
            port: 5174,
            reuseExistingServer: false,
            timeout: 120_000
        }
    ]
})
