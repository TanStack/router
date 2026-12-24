import { runInNewContext } from 'node:vm'
import { VIRTUAL_MODULES } from '@tanstack/start-server-core/virtual-modules'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { DEV_CLIENT_ENTRY, START_ENVIRONMENT_NAMES } from '../src/constants'
import { startManifestPlugin } from '../src/vite/start-manifest-plugin/plugin'

vi.mock('@tanstack/start-server-core/virtual-modules', () => ({
  VIRTUAL_MODULES: {
    startManifest: 'tanstack-start-manifest:v',
  },
}))

describe('startManifestPlugin', () => {
  afterEach(() => vi.unstubAllGlobals())

  test.each([false, true])(
    'captures inline CSS according to the resolved config (%s)',
    (enabled) => {
      vi.stubGlobal('TSS_ROUTES_MANIFEST', { __root__: {} })
      const plugins = startManifestPlugin({
        getConfig: () =>
          ({
            resolvedStartConfig: { basePaths: { publicBase: '/assets' } },
            startConfig: { server: { build: { inlineCss: { enabled } } } },
          }) as any,
      }) as Array<any>
      const capture = plugins.find(
        (item) =>
          item.name === 'tanstack-start:start-manifest-capture-client-build',
      )!
      capture.generateBundle.call(
        { environment: { name: START_ENVIRONMENT_NAMES.client } },
        {},
        {
          'entry.js': {
            type: 'chunk',
            fileName: 'entry.js',
            isEntry: true,
            imports: [],
            dynamicImports: [],
            moduleIds: [],
            viteMetadata: { importedCss: new Set(['root.css']) },
          },
          'root.css': {
            type: 'asset',
            name: 'root.css',
            fileName: 'root.css',
            source: new TextEncoder().encode('.root{color:red}'),
          },
        },
      )
      const plugin = plugins.find(
        (item) => item.name === 'tanstack-start:start-manifest-plugin',
      )!
      const resolvedId = plugin.resolveId.handler(VIRTUAL_MODULES.startManifest)
      const manifest = plugin.load.handler.call(
        {
          environment: {
            name: START_ENVIRONMENT_NAMES.server,
            config: { command: 'build', build: {} },
          },
        },
        resolvedId,
      )

      expect(manifest).toContain('/assets/root.css')
      expect(manifest.includes('.root{color:red}')).toBe(enabled)
    },
  )

  test('ignores client-environment builds that do not contain the configured Start client entry', () => {
    vi.stubGlobal('TSS_ROUTES_MANIFEST', { __root__: {} })
    const startClientEntry = '/app/src/client.tsx'
    const plugins = startManifestPlugin({
      getConfig: () =>
        ({
          resolvedStartConfig: { basePaths: { publicBase: '/' } },
          startConfig: { server: { build: { inlineCss: { enabled: false } } } },
        }) as any,
      getClientEntry: () => startClientEntry,
    }) as Array<any>
    const capture = plugins.find(
      (item) =>
        item.name === 'tanstack-start:start-manifest-capture-client-build',
    )!

    // First build: Start client build
    capture.generateBundle.call(
      { environment: { name: START_ENVIRONMENT_NAMES.client } },
      {},
      {
        'assets/index-start.js': {
          type: 'chunk',
          name: 'index',
          fileName: 'assets/index-start.js',
          isEntry: true,
          facadeModuleId: startClientEntry,
          imports: [],
          dynamicImports: [],
          moduleIds: [startClientEntry],
          viteMetadata: { importedCss: new Set() },
        },
      },
    )

    // Second build in the same client environment: multi-entry build (e.g. Astro islands)
    expect(() =>
      capture.generateBundle.call(
        { environment: { name: START_ENVIRONMENT_NAMES.client } },
        {},
        {
          '_astro/Header.js': {
            type: 'chunk',
            name: 'Header',
            fileName: '_astro/Header.js',
            isEntry: true,
            facadeModuleId: '/app/src/components/Header.tsx',
            imports: [],
            dynamicImports: [],
            moduleIds: ['/app/src/components/Header.tsx'],
            viteMetadata: { importedCss: new Set() },
          },
          '_astro/client.js': {
            type: 'chunk',
            name: 'client',
            fileName: '_astro/client.js',
            isEntry: true,
            facadeModuleId: '/app/node_modules/@astrojs/react/client.js',
            imports: [],
            dynamicImports: [],
            moduleIds: ['/app/node_modules/@astrojs/react/client.js'],
            viteMetadata: { importedCss: new Set() },
          },
        },
      ),
    ).not.toThrow()

    // Third build in the same client environment: single-entry non-Start build
    expect(() =>
      capture.generateBundle.call(
        { environment: { name: START_ENVIRONMENT_NAMES.client } },
        {},
        {
          '_astro/solo.js': {
            type: 'chunk',
            name: 'solo',
            fileName: '_astro/solo.js',
            isEntry: true,
            facadeModuleId: '/app/src/components/Solo.tsx',
            imports: [],
            dynamicImports: [],
            moduleIds: ['/app/src/components/Solo.tsx'],
            viteMetadata: { importedCss: new Set() },
          },
        },
      ),
    ).not.toThrow()

    const plugin = plugins.find(
      (item) => item.name === 'tanstack-start:start-manifest-plugin',
    )!
    const resolvedId = plugin.resolveId.handler(VIRTUAL_MODULES.startManifest)
    const manifest = plugin.load.handler.call(
      {
        environment: {
          name: START_ENVIRONMENT_NAMES.server,
          config: { command: 'build', build: {} },
        },
      },
      resolvedId,
    )

    expect(manifest).toContain('/assets/index-start.js')
    expect(manifest).not.toContain('_astro/')
  })

  test('still throws on multiple entries when the Start client build itself has multiple entries', () => {
    const startClientEntry = '/app/src/client.tsx'
    const plugins = startManifestPlugin({
      getConfig: () =>
        ({
          resolvedStartConfig: { basePaths: { publicBase: '/' } },
          startConfig: { server: { build: { inlineCss: { enabled: false } } } },
        }) as any,
      getClientEntry: () => startClientEntry,
    }) as Array<any>
    const capture = plugins.find(
      (item) =>
        item.name === 'tanstack-start:start-manifest-capture-client-build',
    )!

    expect(() =>
      capture.generateBundle.call(
        { environment: { name: START_ENVIRONMENT_NAMES.client } },
        {},
        {
          'assets/index-start.js': {
            type: 'chunk',
            name: 'index',
            fileName: 'assets/index-start.js',
            isEntry: true,
            facadeModuleId: startClientEntry,
            imports: [],
            dynamicImports: [],
            moduleIds: [startClientEntry],
            viteMetadata: { importedCss: new Set() },
          },
          'assets/extra.js': {
            type: 'chunk',
            name: 'extra',
            fileName: 'assets/extra.js',
            isEntry: true,
            facadeModuleId: '/app/src/extra.tsx',
            imports: [],
            dynamicImports: [],
            moduleIds: ['/app/src/extra.tsx'],
            viteMetadata: { importedCss: new Set() },
          },
        },
      ),
    ).toThrow('multiple entries detected')
  })

  test('uses the virtual client entry during unbundled dev', () => {
    expect(loadDevManifest({ bundledDev: false })).toContain(
      `src: '/@id/${DEV_CLIENT_ENTRY}'`,
    )
  })

  test.each(['/', '/base/'])(
    'loads the bundled runtime before hydration under %s',
    (basePath) => {
      const source = loadDevManifest({
        bundledDev: true,
        basePath,
      })
      const manifest = runInNewContext(
        `${source.replace('export const', 'const')}; tsrStartManifest()`,
      )
      const entries = [
        `${basePath}bundledDevClient.mjs`,
        `${basePath}assets/index.js`,
      ]
      expect(manifest.routes.__root__.preloads).toEqual(entries)
      expect(manifest.routes.__root__.scripts).toEqual(
        entries.map((src) => ({
          attrs: { type: 'module', async: false, src },
        })),
      )
    },
  )
})

function loadDevManifest(opts: { bundledDev: boolean; basePath?: string }) {
  const basePath = opts.basePath ?? '/'
  const plugins = startManifestPlugin({
    getConfig: () =>
      ({
        resolvedStartConfig: {
          basePaths: {
            publicBase: basePath,
          },
        },
      }) as any,
  }) as Array<any>
  const capture = plugins.find(
    (item) =>
      item.name === 'tanstack-start:start-manifest-capture-client-build',
  )!
  capture.configureServer({
    config: { base: basePath },
    environments: {
      [START_ENVIRONMENT_NAMES.client]: {
        bundledDev: opts.bundledDev ? {} : undefined,
      },
    },
  })
  const plugin = plugins.find(
    (item) => item.name === 'tanstack-start:start-manifest-plugin',
  )!
  const resolvedId = plugin.resolveId.handler(VIRTUAL_MODULES.startManifest)

  return plugin.load.handler.call(
    {
      environment: {
        name: START_ENVIRONMENT_NAMES.server,
        config: {
          command: 'serve',
          environments: {
            [START_ENVIRONMENT_NAMES.client]: {
              isBundled: opts.bundledDev,
            },
          },
        },
      },
    },
    resolvedId,
  )
}
