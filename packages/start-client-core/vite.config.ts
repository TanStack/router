import { defineConfig } from 'vitest/config'
import packageJson from './package.json'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    typecheck: { enabled: true },
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
  },
})
