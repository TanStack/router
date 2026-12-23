import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import packageJson from './package.json'

/**
 * Tests that replace `window` or use the web streams of Node.js.
 * They run in a process of their own, all others in the faster `vmThreads` pool.
 */
const processTests = [
  'component-preload-retry.test.tsx',
  'issue-8487-lazy-use-warning.test.tsx',
  'not-found-route-context.test.tsx',
  'renderRouterToStream*.test.tsx',
]

export default defineConfig({
  plugins: [react()],
  // Add 'development' condition for tests to resolve @tanstack/router-core/isServer
  // to the development export (isServer = undefined) instead of node (isServer = true)
  ...(process.env.VITEST && {
    resolve: {
      conditions: ['development'],
    },
  }),
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    environment: 'jsdom',
    typecheck: { enabled: true },
    // Type tests import the package by name; resolve it to the source, not to dist
    alias: [
      {
        find: new RegExp(`^${packageJson.name}$`),
        replacement: fileURLToPath(new URL('./src/index.tsx', import.meta.url)),
      },
    ],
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
