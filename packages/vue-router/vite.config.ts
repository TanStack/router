import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import vueJsx from '@vitejs/plugin-vue-jsx'
import packageJson from './package.json'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/**
 * Tests that replace `document` or use the web streams of Node.js.
 * They run in a process of their own, all others in the faster `vmThreads` pool.
 */
const processTests = [
  'component-preload-retry.test.tsx',
  'renderRouterToStream.test.tsx',
]

export default defineConfig({
  plugins: [vueJsx()],
  resolve: {
    alias: {
      '@tanstack/vue-router': resolve(__dirname, 'src'),
    },
    // Add 'development' condition for tests to resolve @tanstack/router-core/isServer
    // to the development export (isServer = undefined) instead of node (isServer = true)
    ...(process.env.VITEST && { conditions: ['development'] }),
  },
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    environment: 'jsdom',
    typecheck: { enabled: true },
    setupFiles: ['./tests/jest-dom.setup.ts', './tests/setupTests.tsx'],
    projects: [
      {
        extends: true,
        test: {
          name: 'vm',
          pool: 'vmThreads',
          benchmark: { include: [] },
          exclude: [...configDefaults.exclude, ...processTests],
        },
      },
      {
        extends: true,
        test: {
          name: 'process',
          include: processTests,
          typecheck: { enabled: false },
        },
      },
    ],
  },
})
