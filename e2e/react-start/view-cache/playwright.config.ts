import { defineConfig, devices } from '@playwright/test'
import { appServerReady } from '@tanstack/router-e2e-utils'

const distDir = process.env.E2E_DIST_DIR ?? 'dist'
const PORT = Number(process.env.E2E_APP_PORT ?? 0)

console.info(
  'Running with view cache variant:',
  process.env.VITE_VIEW_CACHE_VARIANT ?? 'default',
)

export default defineConfig({
  testDir: './tests',
  workers: 1,
  reporter: [['line']],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `pnpm exec srvx --prod --dir=. -s ${distDir}/client --entry ${distDir}/server/server.js`,
    wait: appServerReady,
    reuseExistingServer: false,
    stdout: 'pipe',
    env: { PORT: String(PORT) },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
