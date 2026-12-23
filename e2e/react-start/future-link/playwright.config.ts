import { defineConfig, devices } from '@playwright/test'
import { appServerReady } from '@tanstack/router-e2e-utils'

const port = Number(process.env.E2E_APP_PORT ?? 0)
const distDir = process.env.E2E_DIST_DIR ?? 'dist'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  reporter: [['line']],
  use: { baseURL: `http://localhost:${port}` },
  webServer: {
    command: `pnpm preview --outDir ${distDir} --port ${port}`,
    wait: appServerReady,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
