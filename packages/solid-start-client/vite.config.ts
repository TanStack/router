import { defineConfig } from 'vitest/config'
import solid from 'vite-plugin-solid'
import packageJson from './package.json'
import type { ViteUserConfig } from 'vitest/config'

export default defineConfig({
  plugins: [solid()] as ViteUserConfig['plugins'],
  resolve: { tsconfigPaths: true },
  test: {
    typecheck: { enabled: true },
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
    setupFiles: ['./src/tests/jest-dom.setup.ts'],
  },
})
