import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import packageJson from './package.json'

// Under Vitest: no file cache of jiti, which loads the route configuration
// files of the apps for the generator (virtual route configs). Its cache is
// the `node_modules/.cache` of the working directory: this package's. No
// outcome change.
if (process.env.VITEST) {
  process.env.JITI_FS_CACHE ??= 'false'
}

const config = defineConfig({
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    // At most 4 test processes per Vitest run: each
    // runs real bundlers, dev servers and its own browser, and Nx runs several
    // packages' tiers at once. More workers add swap and load flakes, not
    // speed. `--maxWorkers` on the command line still overrides it.
    maxWorkers: 4,
    reporters: ['default', '@tanstack/compiler-test-utils/budget-reporter'],
    globalSetup: ['@tanstack/compiler-test-utils/run-directory'],
    // Spies and env stubs a test made are undone before the next test
    // (Vitest's own reset, also after a timeout)
    restoreMocks: true,
    unstubEnvs: true,
    setupFiles: [
      // Each file's environment back after it: its Vite servers run under
      // `NODE_ENV=development`, as `vite dev` does
      '@tanstack/compiler-test-utils/test-scope-setup',
      '@tanstack/compiler-test-utils/pins-setup',
    ],
    // Test files share a worker's modules (the router packages, Vite): every
    // test works in its own temporary app and restores its spies and env
    // stubs, and the route tree helpers share Vite servers only where they
    // forget the app's modules first.
    isolate: false,
    projects: [
      {
        // Fast tier (`test:unit`): generator runs, route trees loaded by the
        // real router in a Vite server in middleware mode, type checks.
        extends: true,
        test: {
          name: 'unit',
          exclude: [...configDefaults.exclude, 'integration/**'],
          // A test runs the generator and loads its tree in a Vite server:
          // seconds on a slow CI runner (macOS arm64 timed out at 5 s)
          testTimeout: 15_000,
        },
      },
      {
        // Slow tier (`test:integration`): one TypeScript program per
        // generated route tree (the trees augment the router's types
        // globally, so they cannot share one).
        extends: true,
        test: {
          name: 'integration',
          include: ['integration/**/*.test.ts'],
          typecheck: { enabled: false },
          testTimeout: 60_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
})

export default mergeConfig(
  config,
  tanstackViteConfig({
    tsconfigPath: './tsconfig.build.json',
    entry: './src/index.ts',
    srcDir: './src',
  }),
)
