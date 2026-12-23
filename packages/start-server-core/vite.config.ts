import { defineConfig } from 'vitest/config'
import packageJson from './package.json'
import { fileURLToPath } from 'node:url'

const fakeStartEntry = fileURLToPath(
  new URL('../start-client-core/src/fake-entries/start.ts', import.meta.url),
)
const fakeRouterEntry = fileURLToPath(
  new URL('../start-client-core/src/fake-entries/router.ts', import.meta.url),
)
const fakeStartManifest = fileURLToPath(
  new URL('./tests/fixtures/start-manifest.ts', import.meta.url),
)
const fakePluginAdapters = fileURLToPath(
  new URL('./src/empty-plugin-adapters.ts', import.meta.url),
)
const fakeServerFnResolver = fileURLToPath(
  new URL('./src/fake-start-server-fn-resolver.ts', import.meta.url),
)

export default defineConfig({
  resolve: {
    alias: {
      '#tanstack-start-entry': fakeStartEntry,
      '#tanstack-router-entry': fakeRouterEntry,
      '#tanstack-start-plugin-adapters': fakePluginAdapters,
      '#tanstack-start-server-fn-resolver': fakeServerFnResolver,
      'tanstack-start-manifest:v': fakeStartManifest,
    },
  },
  test: {
    include: ['**/*.{test-d,test,spec}.?(c|m)[jt]s?(x)'],
    name: packageJson.name,
    watch: false,
    environment: 'jsdom',
    // Type tests import the package by name; resolve it to the source, not to dist
    alias: [
      {
        find: new RegExp(`^${packageJson.name}$`),
        replacement: fileURLToPath(new URL('./src/index.tsx', import.meta.url)),
      },
    ],
  },
})
