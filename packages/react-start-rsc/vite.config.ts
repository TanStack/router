import { defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import react from '@vitejs/plugin-react'
import { copyFilesPlugin } from '@tanstack/router-utils'
import packageJson from './package.json'
// Main's runtime tests (RSC components, streams, the proxy, and the types of
// the public API), at main's paths and unchanged: `test:noncompiler` runs
// them; the compiler projects leave them out. Paths relative to `tests/`.
import noncompilerTests from './tests/noncompiler-tests.json' with { type: 'json' }

// The files whose tests run at once (`integration-concurrent`), and the
// only ones whose tests use the context fixtures (`tests/integration/test.ts`;
// ESLint keeps the serial openers out of them).
import concurrentTests from './tests/concurrent-tests.json' with { type: 'json' }

/** What both integration projects run with. */
const integration = {
  environment: 'node',
  // The dev servers and their module runners run in the test
  // process, and `vite dev` runs with `development`: Vitest's `test`
  // would be baked into the served client code (e.g. the RSC HMR
  // client is set up under `development` only).
  env: { NODE_ENV: 'development' },
  // (each file ends with the process environment it started with)
  setupFiles: ['@tanstack/compiler-test-utils/test-scope-setup'],
  // Every test: RSC builds and dev servers of Vite and Rsbuild, and pages,
  // take up to two minutes under load (a hook that builds says so)
  testTimeout: 120_000,
  hookTimeout: 60_000,
}

const config = defineConfig({
  resolve: {
    alias: {
      'virtual:tanstack-rsc-browser-decode': '@vitejs/plugin-rsc/browser',
    },
  },
  plugins: [
    react(),
    copyFilesPlugin({
      pattern: ['*.ts', '*.tsx', '!*.d.ts'],
      fromDir: 'src/entry',
      toDir: 'dist/plugin/entry',
    }),
  ],
  test: {
    name: packageJson.name,
    watch: false,
    // At most 4 test processes per Vitest run: each
    // runs real bundlers, dev servers and its own browser, and Nx runs several
    // packages' tiers at once. More workers add swap and load flakes, not
    // speed. `--maxWorkers` on the command line still overrides it.
    maxWorkers: 4,
    globalSetup: ['@tanstack/compiler-test-utils/run-directory'],
    // Spies and env stubs a test made are undone before the next test
    // (Vitest's own reset, also after a timeout)
    restoreMocks: true,
    unstubEnvs: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'noncompiler',
          dir: './tests',
          include: noncompilerTests,
          environment: 'jsdom',
          // (the client serialization adapter's dev-only HMR import)
          alias: {
            'virtual:tanstack-rsc-hmr': new URL(
              './tests/stubs/rsc-hmr.ts',
              import.meta.url,
            ).pathname,
          },
          setupFiles: ['./tests/setup.ts'],
        },
      },
      {
        // Slow tier (`test:integration`): real Start apps with RSC on Vite
        // and Rsbuild dev servers and builds, and real browser pages. Its
        // Nx target builds `@tanstack/react-start` first.
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts?(x)'],
          exclude: concurrentTests,
          ...integration,
        },
      },
      {
        // The files whose one build is opened by an `aroundAll` their tests
        // run inside, each test a page of its own on it: their tests run at
        // once.
        extends: true,
        test: {
          name: 'integration-concurrent',
          include: concurrentTests,
          sequence: { concurrent: true },
          maxConcurrency: 4,
          ...integration,
          // What its tests print, read for the file (`concurrent-setup`);
          // no spy reset before each test, which would end that capture
          restoreMocks: false,
          setupFiles: [
            ...integration.setupFiles,
            '@tanstack/compiler-test-utils/concurrent-setup',
          ],
        },
      },
    ],
  },
})

export default mergeConfig(
  config,
  tanstackViteConfig({
    srcDir: './src',
    entry: [
      './src/index.ts',
      './src/index.rsc.ts',
      './src/serialization.client.ts',
      './src/serialization.server.ts',
      './src/plugin/vite.ts',
      './src/entry/rsc.tsx',
      './src/rsbuild/ssr-decode.ts',
      './src/rsbuild/browser-decode.ts',
    ],
    cjs: false,
    // Externalize virtual modules and SSR-only imports - resolved at runtime by Vite plugins
    externalDeps: [
      'virtual:tanstack-rsc-runtime',
      'virtual:tanstack-rsc-browser-decode',
      'virtual:tanstack-rsc-ssr-decode',
      'virtual:tanstack-rsc-hmr',
      '#tanstack-start-server-fn-resolver',
      'react-server-dom-rspack/client.node',
      'react-server-dom-rspack/client.browser',
      'react-server-dom-rspack/server',
    ],
  }),
)
