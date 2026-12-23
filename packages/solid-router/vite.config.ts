import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import solid from 'vite-plugin-solid'
import packageJson from './package.json'
import type { ViteUserConfig } from 'vitest/config'

/**
 * Tests that replace `window`, run a build, or use globals of Node.js.
 * They run in a process of their own, all others in the faster `vmThreads` pool.
 */
const processTests = [
  'CatchBoundary.test.tsx',
  'component-preload-retry.test.tsx',
  'lazyRouteComponent.production.test.tsx',
  'loaders.test.tsx',
  'renderRouterToStream.test.tsx',
]

export default defineConfig(({ mode }) => {
  if (mode === 'server') {
    return {
      plugins: [solid({ ssr: true })] as ViteUserConfig['plugins'],
      test: {
        name: `${packageJson.name} (server)`,
        dir: './tests/server',
        watch: false,
        environment: 'node',
        typecheck: { enabled: true },
        server: {
          deps: {
            inline: [/@solidjs/, /@tanstack\/solid-store/],
          },
        },
      },
    }
  }

  return {
    plugins: [solid()] as ViteUserConfig['plugins'],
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
          replacement: fileURLToPath(
            new URL('./src/index.tsx', import.meta.url),
          ),
        },
      ],
      setupFiles: ['./tests/jest-dom.setup.ts', './tests/setupTests.tsx'],
      server: {
        deps: {
          inline: [/@solidjs/, /@tanstack\/solid-store/],
        },
      },
      projects: [
        {
          extends: true,
          test: {
            name: 'vm',
            pool: 'vmThreads',
            benchmark: { include: [] },
            exclude: [...configDefaults.exclude, 'server', ...processTests],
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
  }
})
