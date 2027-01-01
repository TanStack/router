import { defineConfig } from '@playwright/test'

const baseURL = 'http://localhost:3111'

export default defineConfig({
  testDir: './tests',
  use: { baseURL },
  webServer: {
    command: 'pnpm preview --port 3111 --strictPort',
    url: baseURL,
  },
})
