import path from 'node:path'
import { defineConfig } from 'vitest/config'
import minifyScriptPlugin from './vite-minify-plugin'
import packageJson from './package.json'
import type { ViteUserConfig } from 'vitest/config'

/**
 * Tests that replace or delete `window`, which a VM context does not allow, or
 * that test the web streams of Node.js.
 * They run in a process of their own, all others in the faster `vmThreads` pool.
 */
const processTests = [
  'RawStream.test.ts',
  'dangerous-protocols.test.ts',
  'document-navigation-blocking.test.ts',
  'document-navigation.test.ts',
  'hydrate.test.ts',
  'hydrated-stay-match-data.test.ts',
  'hydration-asset-context-order.test.ts',
  'hydration-boundary-chunks.test.ts',
  'hydration-currentness.test.ts',
  'hydration-terminal-error-child-head.test.ts',
  'issue-5106-hydrated-notfound-boundary.test.ts',
  'issue-7942-repro.test.ts',
  'load.test.ts',
  'public-hydration-contract.test.ts',
  'redirect-target-error.test.ts',
  'ssr-server-cleanup.test.ts',
  'ssr-streaming.test.ts',
  'transformStreamBackpressure.perf.test.ts',
  'transformStreamWithRouter.test.ts',
]

export default defineConfig({
  plugins: [minifyScriptPlugin()] as ViteUserConfig['plugins'],
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    environment: 'jsdom',
    typecheck: { enabled: true },
    // Perf tests are gated by env var and excluded from default runs.
    // To run: RUN_BACKPRESSURE_PERF=1 pnpm vitest run transformStreamBackpressure
    exclude:
      process.env.RUN_BACKPRESSURE_PERF === '1'
        ? ['**/node_modules/**']
        : ['**/*.perf.test.ts', '**/node_modules/**'],
    alias: [
      // For tests only, resolve to development.ts which returns undefined
      // so that router.isServer fallback is used
      {
        find: '@tanstack/router-core/isServer',
        replacement: path.resolve(__dirname, 'src/isServer/development.ts'),
      },
      // Type tests import the package by name; resolve it to the source, not to dist
      {
        find: /^@tanstack\/router-core$/,
        replacement: path.resolve(__dirname, 'src/index.ts'),
      },
      {
        find: /^@tanstack\/router-core\/ssr\/server$/,
        replacement: path.resolve(__dirname, 'src/ssr/server.ts'),
      },
    ],
    projects: [
      {
        extends: true,
        test: {
          name: 'vm',
          pool: 'vmThreads',
          benchmark: { include: [] },
          exclude: processTests,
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
