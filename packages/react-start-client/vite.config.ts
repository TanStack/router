import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import packageJson from './package.json'
import type { ViteUserConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()] as ViteUserConfig['plugins'],
  resolve: { tsconfigPaths: true },
  test: {
    include: ['**/*.{test-d,test,spec}.?(c|m)[jt]s?(x)'],
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
    setupFiles: ['./src/tests/setupTests.tsx'],
  },
})
