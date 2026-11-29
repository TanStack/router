/**
 * Router plugin options and entry points, through real builds: what each
 * option changes in the output or on disk.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  tanStackRouterCodeSplitter,
  tanstackRouterGenerator,
} from '../../src/vite'
import {
  TanStackRouterCodeSplitterRspack,
  TanStackRouterGeneratorRspack,
} from '../../src/rspack'
import { tanstackRouter as tanstackRouterEsbuild } from '../../src/esbuild'
import {
  build,
  buildWithRsbuild,
  clientMountEntry,
  routeApp,
  routeHead,
} from '../build-harness'
import type {
  BuildResult,
  Bundler,
} from '@tanstack/compiler-test-utils/build-harness'
import type { RouterPluginOptions } from '../build-harness'

const bundlers = ['vite', 'rspack', 'webpack'] as const

const route = (routePath = '/') => `${routeHead()}function Page() {
  return <p>MARK_COMPONENT</p>
}
export const Route = createFileRoute('${routePath}')({
  staticData: { label: 'MARK_ROUTE' },
  component: Page,
})
`

/** `clientMountEntry` and `renderTree()`: the app at `/` through the real router. */
const treeEntry = `${clientMountEntry}import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export async function renderTree() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  flushSync(() => root.render(createElement(RouterProvider, { router })))
  for (let tries = 0; tries < 200 && !container.innerHTML.includes('MARK_COMPONENT'); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  const html = container.innerHTML
  root.unmount()
  container.remove()
  return html
}
`

async function buildRoute(
  bundler: Bundler,
  pluginOptions: RouterPluginOptions,
  options: {
    files?: Record<string, string>
    routes?: (config: RouterPluginOptions) => Array<unknown>
    script?: string
  } = {},
) {
  const app = await build({
    bundler,
    env: 'client',
    // (no outcome here depends on terser)
    ...(bundler === 'webpack' && { minify: false }),
    pluginOptions,
    routerPlugins: options.routes,
    files: routeApp(options.files?.['routes/index.tsx'] ?? route(), {
      env: 'client',
      files: options.files,
    }),
  })
  const run = await app.run(
    `await entry.mount(entry.Route.options.component)\n${options.script ?? ''}`,
  )
  return { app, html: run.html, result: run.result }
}

const read = (app: BuildResult, file: string) =>
  readFile(path.join(app.root, file), 'utf8').catch(() => null)

// The default per entry (each resolves an absent option itself), and an
// explicit `false` on Vite.
test.each([
  { bundler: 'vite', autoCodeSplitting: false },
  ...([...bundlers, 'esbuild'] as const).map((bundler) => ({
    bundler,
    autoCodeSplitting: undefined,
  })),
] as const)(
  'autoCodeSplitting: $autoCodeSplitting splits nothing and still generates the route tree ($bundler)',
  async ({ bundler, autoCodeSplitting }) => {
    const { app, html, result } = await buildRoute(
      bundler,
      { autoCodeSplitting },
      {
        files: { 'entry.ts': treeEntry },
        script: 'return await entry.renderTree()',
      },
    )
    expect(app.where('MARK_COMPONENT')).toBe('eager')
    expect(html).toContain('MARK_COMPONENT')
    expect(await read(app, 'routeTree.gen.ts')).not.toBeNull()
    expect(result).toContain('MARK_COMPONENT')
  },
)

describe('plugin.vite.environmentName', () => {
  test.each([
    ['client', 'lazy'],
    ['ssr', 'eager'],
  ] as const)(
    'with %s code-splits only that environment (client build: %s)',
    async (environmentName, placement) => {
      const { app, html } = await buildRoute('vite', {
        plugin: { vite: { environmentName } },
      })
      expect(app.where('MARK_COMPONENT')).toBe(placement)
      expect(html).toContain('MARK_COMPONENT')
    },
  )
})

test('a context not made by createRouterPluginContext() fails the build, naming the factory (vite)', async () => {
  const context = { routesByFile: new Map() }
  await expect(
    build({
      bundler: 'vite',
      env: 'client',
      files: routeApp(route(), { env: 'client' }),
      routerPlugins: (config) => [
        tanstackRouterGenerator(config, context),
        ...tanStackRouterCodeSplitter(config, context),
      ],
    }),
  ).rejects.toThrow(
    /`createRouterPluginContext\(\)` from '@tanstack\/router-plugin\/context'/,
  )
})

// An options callback returns `Partial<Config>`: what it leaves out takes the
// defaults, as with an options object.
test.each([
  {
    bundler: 'rspack',
    generator: TanStackRouterGeneratorRspack,
    splitter: TanStackRouterCodeSplitterRspack,
  },
  {
    bundler: 'vite',
    generator: tanstackRouterGenerator,
    splitter: tanStackRouterCodeSplitter,
  },
] as const)(
  'an options callback returning some options splits the route ($bundler)',
  async ({ bundler, generator, splitter }) => {
    const { app, html } = await buildRoute(
      bundler,
      {},
      {
        routes: (config) => [
          generator(() => ({
            routesDirectory: config.routesDirectory,
            generatedRouteTree: config.generatedRouteTree,
          })),
          splitter(() => ({
            routesDirectory: config.routesDirectory,
            generatedRouteTree: config.generatedRouteTree,
          })),
        ],
      },
    )
    expect(app.where('MARK_COMPONENT')).toBe('lazy')
    expect(html).toContain('MARK_COMPONENT')
  },
)

// Relative paths resolve against the compiler's `context` (esbuild's
// `absWorkingDir`), as Vite's resolve against its `root`: the app builds from
// another working directory.
test.each([
  { bundler: 'rspack', placement: 'lazy' },
  { bundler: 'webpack', placement: 'lazy' },
  // (esbuild does not split)
  { bundler: 'esbuild', placement: 'eager' },
] as const)(
  'relative routes paths resolve against the compiler context ($bundler)',
  async ({ bundler, placement }) => {
    const { tanstackRouter } = await import(`../../src/${bundler}`)
    const { app, html } = await buildRoute(
      bundler,
      {},
      {
        routes: (config) => [
          tanstackRouter({
            ...config,
            autoCodeSplitting: placement === 'lazy',
            routesDirectory: './routes',
            generatedRouteTree: './routeTree.gen.ts',
          }),
        ],
      },
    )
    expect(app.where('MARK_COMPONENT')).toBe(placement)
    expect(html).toContain('MARK_COMPONENT')
  },
)

// The app's tsr.config.json, under esbuild's `absWorkingDir`, asks for
// splitting, which esbuild refuses, an options callback's too.
test('autoCodeSplitting in tsr.config.json refuses the esbuild build (an options callback)', async () => {
  await expect(
    buildRoute(
      'esbuild',
      {},
      {
        files: {
          'tsr.config.json': JSON.stringify({ autoCodeSplitting: true }),
        },
        routes: (config) => [
          tanstackRouterEsbuild(() => ({
            routesDirectory: config.routesDirectory,
            generatedRouteTree: config.generatedRouteTree,
          })),
        ],
      },
    ),
  ).rejects.toThrow(
    /route code splitting \(`autoCodeSplitting`\) is not supported with esbuild/,
  )
})

// `mode: 'none'` builds without a dev server: no route HMR code
test("an Rsbuild build with mode: 'none' ships no route HMR", async () => {
  const app = await buildWithRsbuild({
    files: routeApp(route(), { env: 'client' }),
    rsbuildConfig: { mode: 'none' },
  })
  expect(app.where('MARK_COMPONENT')).toBe('lazy')
  expect(app.where('__tsrRouteHmr')).toBe('nowhere')
})
