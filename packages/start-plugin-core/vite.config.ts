import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'
import { tanstackViteConfig } from '@tanstack/vite-config'
import packageJson from './package.json'

/** The build output (`dist`) of this package and of the Start packages the tests use. */
const builtStartPackages =
  /\/packages\/(?:start-plugin-core|react-start|vue-start)\/dist\//

const config = defineConfig({
  test: {
    name: packageJson.name,
    dir: './tests',
    watch: false,
    projects: [
      {
        // `test:unit`
        extends: true,
        test: {
          name: 'unit',
          exclude: [...configDefaults.exclude, 'integration/**'],
          typecheck: { enabled: true },
        },
      },
      {
        // `test:integration`: real builds and dev servers of Start apps
        // (`tests/integration/start-app.ts`), with the built Start packages.
        // Node loads them, as it loads an installed package, so the plugin
        // and the loaders Rspack loads from the same `dist` share one module
        // instance.
        extends: true,
        test: {
          name: 'integration',
          include: ['integration/**/*.test.ts'],
          server: { deps: { external: [builtStartPackages] } },
        },
      },
    ],
  },
})

export default mergeConfig(
  config,
  tanstackViteConfig({
    tsconfigPath: './tsconfig.build.json',
    entry: [
      './src/index.ts',
      './src/utils.ts',
      './src/vite/index.ts',
      './src/rsbuild/index.ts',
      './src/rsbuild/types.ts',
      './src/rsbuild/import-protection-loader.ts',
      './src/rsbuild/mock-loader.ts',
      './src/rsbuild/mock.ts',
      './src/rsbuild/start-compiler-metadata-loader.ts',
    ],
    srcDir: './src',
    outDir: './dist',
    cjs: false,
  }),
)
