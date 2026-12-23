import { configDefaults, defineConfig } from 'vitest/config'
import packageJson from './package.json'

/** The build output (`dist`) of this package and of the Start packages the tests use. */
const builtStartPackages =
  /\/packages\/(?:start-plugin-core|react-start|vue-start)\/dist\//

export default defineConfig({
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
