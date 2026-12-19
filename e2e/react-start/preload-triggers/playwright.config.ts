import { defineConfig, devices } from '@playwright/test'
import { appServerReady } from '@tanstack/router-e2e-utils'

const port = process.env.E2E_APP_PORT ?? '0'
const distDir = process.env.E2E_DIST_DIR ?? 'dist-vite-ssr'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  reporter: [['line']],
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `pnpm exec srvx --prod --dir=. -s ${distDir}/client --entry ${distDir}/server/server.js`,
    wait: appServerReady,
    reuseExistingServer: false,
    stdout: 'pipe',
    env: { NODE_ENV: 'production', PORT: port },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
