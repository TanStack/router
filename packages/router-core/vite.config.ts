import path from 'node:path'
import { defineConfig } from 'vitest/config'
import minifyScriptPlugin from './vite-minify-plugin'
import { vmProjects } from '../../scripts/vitest-projects.js'
import packageJson from './package.json'
import type { ViteUserConfig } from 'vitest/config'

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
      {
        find: '@tanstack/router-core/isSpaMode',
        replacement: path.resolve(__dirname, 'src/isSpaMode/disabled.ts'),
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
    ...vmProjects(path.resolve(__dirname, 'tests')),
  },
})
