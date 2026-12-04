/**
 * A Vite dev server with the router plugin (React, routes in `routes/`, code
 * splitting on) on a temporary app; route module export checks run in a real
 * page through `route-app.ts`.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { expect } from 'vitest'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { tanstackRouter } from '../src/vite'
import { rootRouteOf } from './build-harness'
import { loadRoute } from './route-app'
import type {
  DevServer,
  DevServerOptions,
} from '@tanstack/compiler-test-utils/dev-server'
import type { PluginOption } from 'vite'
import type { Config } from '../src'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

export { rootRoute } from './build-harness'

export interface RouterDevServerOptions extends Omit<
  DevServerOptions,
  'dir' | 'plugins'
> {
  /** Over the harness defaults; `null`: none (`tsr.config.json`). */
  pluginOptions?: Partial<Config> | null
  /** Vite plugins after the router plugin. */
  plugins?: Array<PluginOption>
}

/**
 * The route tree rendered at `pathname` in the SSR environment through the
 * real router (`router.load()`) and React.
 */
export async function renderRoutePath(
  server: Pick<DevServer, 'import'>,
  pathname: string,
): Promise<string> {
  const { routeTree } = await server.import('/routeTree.gen.ts')
  const { RouterProvider, createMemoryHistory, createRouter } =
    await server.import('@tanstack/react-router')
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [pathname] }),
  })
  await router.load()
  return renderToString(createElement(RouterProvider, { router }))
}

/** An app module importing the route module's namespace as `bindings`. */
export const exportsImporter = `import * as route from './route'
export const bindings = route
`

/** Without `verbatimModuleSyntax`: type-only imports are dropped. */
export const appTsconfig = {
  verbatimModuleSyntax: false,
  isolatedModules: true,
}

/**
 * `route` at `/page` (React HMR, component and loader split) next to a
 * module importing its exports: each export in `exported` is a component the
 * listed options render as, reporting its identity through `see.ts`; the
 * page renders the component through the router.
 */
export async function expectExportedRouteOptions(
  route: string,
  exported: Record<string, Array<string>>,
  autoCodeSplitting: boolean,
  /** The option renders the instance importers get (a chunk may copy a pure one). */
  sharedInstance = true,
  lazy = autoCodeSplitting,
) {
  const app = await loadRoute(`import { see } from './see'\n${route}`, {
    routeId: '/page',
    hmr: true,
    tsconfig: appTsconfig,
    pluginOptions: {
      autoCodeSplitting,
      codeSplittingOptions: { defaultBehavior: [['component'], ['loader']] },
    },
    files: {
      'see.ts': `export const seen: Array<unknown> = []
export function see(component: unknown) { seen.push(component) }`,
      'importer.ts': exportsImporter,
    },
  })
  // (before the run below loads the component's chunk)
  expect(await app.isLazy('component'), 'the component is split').toBe(lazy)
  const result = await app.run<{
    exports: Record<
      string,
      {
        type: string
        rendered: string | null
        options: Record<string, { html: string; sees: boolean }>
      }
    >
    page: string
    component: string
  }>(`const { bindings } = await app('importer.ts')
const { seen } = await app('see.ts')
const out = {}
for (const [name, keys] of Object.entries(${JSON.stringify(exported)})) {
  const value = bindings[name]
  const entry = { type: typeof value, rendered: null, options: {} }
  if (typeof value === 'function') entry.rendered = await renderComponent(value)
  for (const key of keys) {
    const option = await load(key)
    seen.length = 0
    const html = await renderComponent(option)
    // (equal HTML cannot tell a copied function or class)
    entry.options[key] = { html, sees: seen.includes(value) }
  }
  out[name] = entry
}
return { exports: out, page: await renderRoute({ at: '/page' }), component: await render('component') }`)
  for (const [name, keys] of Object.entries(exported)) {
    const entry = result.exports[name]!
    expect(entry.type, `${name} is a component`).toBe('function')
    expect(entry.rendered, `${name} renders`).not.toBe('')
    for (const key of keys) {
      expect(entry.options[key]!.html, `${key} renders as ${name}`).toBe(
        entry.rendered,
      )
      if (sharedInstance) {
        expect(
          entry.options[key]!.sees,
          `${key} renders the imported ${name} instance`,
        ).toBe(true)
      }
    }
  }
  expect(result.page).toContain(result.component)
}

/**
 * A case of `expectExportedRouteOptions`; `split`: whether the component is
 * split (one exported by its declaration stays, as a class does).
 */
export type ExportedRouteOptionsCase = {
  name: string
  declaration: string
  options: string
  exported: Record<string, Array<string>>
  split: boolean
}

/**
 * An exported overloaded, aliased function called by `beforeLoad` and the
 * split `loader`: importers get one working function, both options work.
 */
export async function expectSharedOverloads(autoCodeSplitting: boolean) {
  const app = await loadRoute(
    `import { createFileRoute } from '@tanstack/react-router'
export function helper(value: string): string
export function helper(value: number): number
export function helper(value: string | number) { return value }
export { helper as helperAlias }
export const Route = createFileRoute('/page')({
  component: () => null,
  beforeLoad: () => helper('before'),
  loader: () => helper(42),
})`,
    {
      routeId: '/page',
      hmr: true,
      tsconfig: appTsconfig,
      pluginOptions: {
        autoCodeSplitting,
        codeSplittingOptions: { defaultBehavior: [['component'], ['loader']] },
      },
      files: { 'importer.ts': exportsImporter },
    },
  )
  expect(
    await app.run(`const { bindings } = await app('importer.ts')
return [
  bindings.helper('imported'),
  bindings.helperAlias === bindings.helper,
  bindings.Route.options.beforeLoad(),
  await bindings.Route.options.loader(),
]`),
  ).toEqual(['imported', true, 'before', 42])
}

/** A Vite dev server with the router plugin on `files` (an empty root by default). */
export function routerDevServer(
  options: RouterDevServerOptions,
): Promise<DevServer> {
  return closeAtEnd(() => startRouterDevServer(options))
}

/** `routerDevServer` whose caller closes it. */
export function startRouterDevServer(
  options: RouterDevServerOptions,
): Promise<DevServer> {
  const {
    files,
    pluginOptions = {},
    plugins = [],
    ...devServerOptions
  } = options
  return createDevServer({
    dir: harnessDir,
    prefix: '.router-dev-server-',
    ...devServerOptions,
    files: {
      // The app's own (Vite watches one it reads outside the root)
      'tsconfig.json': JSON.stringify({ compilerOptions: { allowJs: true } }),
      'routes/__root.tsx': rootRouteOf(pluginOptions?.target),
      ...files,
    },
    plugins: () => [
      tanstackRouter(
        pluginOptions === null
          ? {}
          : {
              target: 'react',
              routesDirectory: './routes',
              generatedRouteTree: './routeTree.gen.ts',
              autoCodeSplitting: true,
              ...pluginOptions,
            },
      ),
      ...plugins,
    ],
  })
}
