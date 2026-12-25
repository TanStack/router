import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import packageJson from './package.json'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    alias: {
      '#tanstack-start-deployment-metadata': fileURLToPath(
        new URL('./src/empty-deployment-metadata.ts', import.meta.url),
      ),
    },
    typecheck: { enabled: true },
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
  },
})
