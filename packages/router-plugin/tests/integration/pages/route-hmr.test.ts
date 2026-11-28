/**
 * Route modules compiled with HMR evaluate and render where a dev server runs
 * them, with or without a hot API, and keep no React code for Solid and Vue.
 */
import { SourceMap } from 'node:module'
import { parseSync } from 'vite'
import { describe, expect, it, test } from 'vitest'
import { renderRoutePath, routerDevServer } from '../../dev-server'
import { expectValidModules, head, loadRoute } from '../../route-app'
import type {
  RouteApp,
  RouteAppOptions,
  TargetFramework,
} from '../../route-app'
import type { Plugin } from 'vite'

const fileRoute = (
  data: string,
  options: string,
  declarations = '',
  framework: TargetFramework = 'react',
) => `import { createFileRoute } from '@tanstack/${framework}-router'
${declarations}
export const Route = createFileRoute('/')({
  loader: () => '${data}',
  ${options}
})`

const posts = (version: string) => `function PostsComponent() {
  return <div>posts ${version}</div>
}
function PostsErrorComponent() {
  return <div>Error loading posts ${version}</div>
}`

/** A request path of React, React DOM or the React router (pre-bundled or not). */
const reactPackage =
  /\/node_modules\/(?:\.vite\/deps\/(?:react|react-dom|@tanstack_react-router)[._-]|react\/|react-dom\/)|\/packages\/react-router\//

describe('the modules of a Solid or Vue route compiled with HMR', () => {
  // Loading the route and every option it splits requests nothing of React
  test.each(['solid', 'vue'] as const)(
    '%s: import the router package of the framework and no React code',
    async (framework) => {
      const route = await loadRoute(
        fileRoute(
          'data',
          'component: PostsComponent,',
          `function PostsComponent() {
  return <div>posts</div>
}`,
          framework,
        ),
        {
          targetFramework: framework,
          hmr: true,
        },
      )
      const { html, requests } = await route.run<{
        html: string
        requests: Array<string>
      }>(`for (const option of ['component', 'errorComponent', 'pendingComponent', 'notFoundComponent', 'loader']) {
  await trigger(option)
}
const html = await renderRoute()
return {
  html,
  requests: performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname),
}`)
      expect(html).toContain('posts')
      expect(requests.filter((request) => reactPackage.test(request))).toEqual(
        [],
      )
    },
  )
})

/** Whether the app's modules see a hot API and a `window`. */
const environmentProbe = {
  'environment.ts': `export const environment = {
  hot: typeof import.meta.hot,
  webpackHot: typeof (import.meta as any).webpackHot,
  window: typeof window,
}
`,
  // React's server renderer as an app's SSR code imports it
  'ssr-render.ts': `import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
export const render = (component: any) => renderToString(createElement(component))
`,
}

const withoutHmr: Plugin = {
  name: 'app:no-hmr',
  config: () => ({ server: { hmr: false } }),
}

interface Host {
  name: string
  /** Where the route module runs: a page, or the SSR module runner. */
  side: 'page' | 'ssr'
  /** The dev server runs without HMR (no hot API in its modules). */
  noHmr?: boolean
  /** What the modules see there (the row's precondition). */
  environment: { hot: string; webpackHot: string; window: string }
}

/** The loader's value, the component's HTML and the environment where `host` runs the route. */
async function runWhere(route: RouteApp, host: Host) {
  if (host.side === 'page') {
    return route.run(`return {
  data: await options.loader(),
  html: await render('component'),
  environment: (await app('environment.ts')).environment,
}`)
  }
  const { Route } = await route.host.importServer(route.url)
  const { render } = await route.host.importServer('/ssr-render.ts')
  const { environment } = await route.host.importServer('/environment.ts')
  const component = Route.options.component
  await component.preload?.()
  return {
    data: await Route.options.loader(),
    html: render(component),
    environment,
  }
}

describe('route modules compiled for the dev server', () => {
  // #7074 / J3.8: initial evaluation with or without a hot API, with or
  // without `window`, and no router on the page yet.
  const vite: Array<Host> = [
    {
      name: 'a page (hot API present, window)',
      side: 'page',
      environment: { hot: 'object', webpackHot: 'undefined', window: 'object' },
    },
    {
      name: 'the SSR module runner (hot API present, no window)',
      side: 'ssr',
      environment: {
        hot: 'object',
        webpackHot: 'undefined',
        window: 'undefined',
      },
    },
    {
      name: 'the SSR module runner of a dev server without HMR (no hot API, no window)',
      side: 'ssr',
      noHmr: true,
      environment: {
        hot: 'undefined',
        webpackHot: 'undefined',
        window: 'undefined',
      },
    },
  ]
  describe.each([
    {
      name: 'a split route',
      route: fileRoute('data', 'component: PostsComponent,', posts('data')),
      html: '<div>posts data</div>',
    },
    {
      name: 'a root route',
      route: `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({
  loader: () => 'data',
  component: () => <div>root</div>,
})`,
      html: '<div>root</div>',
    },
  ])('$name', ({ route, html }) => {
    it.each(vite)('renders and loads in $name', async (host) => {
      const options: RouteAppOptions = {
        hmr: true,
        files: environmentProbe,
        ...(host.noHmr && { plugins: { before: [withoutHmr] } }),
      }
      const loaded = await loadRoute(route, options)
      expect(await runWhere(loaded, host)).toEqual({
        data: 'data',
        html,
        environment: host.environment,
      })
    })
  })

  it.each([false, true])(
    'renders a dev-SSR route and its loader through Vite (autoCodeSplitting: %s)',
    async (autoCodeSplitting) => {
      const server = await routerDevServer({
        pluginOptions: { autoCodeSplitting },
        files: {
          'routes/index.tsx': `${head}function Page() {
  return <p>SSR {Route.useLoaderData()}</p>
}
export const Route = createFileRoute('/')({ loader: () => 'data', component: Page })`,
        },
      })
      expect(await renderRoutePath(server, '/')).toContain(
        '<p>SSR <!-- -->data</p>',
      )
    },
  )

  it('split options under quoted keys like the others', async () => {
    const route = await loadRoute(
      `${head}function Page() {
  return <p>page</p>
}
function Err() {
  return <p>error</p>
}
export const Route = createFileRoute('/')({ 'component': Page, 'errorComponent': Err })`,
      { hmr: true },
    )
    await expectValidModules(route)
    expect(await route.groups()).toEqual([['component'], ['errorComponent']])
    expect(
      await route.run(
        `return [await render('component'), await render('errorComponent')]`,
      ),
    ).toEqual(['<p>page</p>', '<p>error</p>'])
  })

  it('keep an explicitly undefined component undefined', async () => {
    const route = await loadRoute(
      `${head}export const Route = createFileRoute('/')({
  component: undefined,
})`,
      { hmr: true },
    )
    await expectValidModules(route)
    expect(await route.isLazy('component')).toBe(false)
    expect(
      await route.run(
        `return ['component' in options, options.component === undefined]`,
      ),
    ).toEqual([true, true])
  })
})

/** Where the string literal `value` starts in `code` (an independent parse). */
function markerOffset(code: string, value: string) {
  let found: number | undefined
  const visit = (node: unknown) => {
    if (found !== undefined || !node || typeof node !== 'object') {
      return
    }
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    const current = node as Record<string, any>
    if (current.type === 'Literal' && current.value === value) {
      found = current.start
      return
    }
    Object.values(current).forEach(visit)
  }
  visit(parseSync('module.js', code, { sourceType: 'module' }).program)
  expect(
    found,
    `the served module holds ${JSON.stringify(value)}`,
  ).toBeDefined()
  return found!
}

describe('route HMR in a Vite dev server without automatic code splitting', () => {
  // Vite's SSR transform serves `import.meta` as `__vite_ssr_import_meta__`;
  // the hot API read as a member, whatever its spelling
  const hasRouteHmr = (code: string) =>
    /(?:import\.meta|__vite_ssr_import_meta__)\s*(?:\.\s*hot\b|\[\s*(['"`])hot\1\s*\])/.test(
      code,
    )

  // No module the excluded environment serves from the route module holds
  // route HMR code, but Vite's client and externalized packages.
  test('serves no route HMR code to an environment plugin.vite.environmentName does not name', async () => {
    const server = await routerDevServer({
      pluginOptions: {
        autoCodeSplitting: false,
        plugin: { vite: { environmentName: 'client' } },
      },
      files: {
        'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ loader: () => 'x' })`,
      },
    })
    const served = await server.load('/routes/index.tsx', {
      environment: 'ssr',
      skip: /^\/@(?:vite|react-refresh)\b|^[^./]/,
    })
    for (const [url, code] of Object.entries(served)) {
      expect(hasRouteHmr(code), url).toBe(false)
    }
    // The named environment gets code the check recognises
    const client = await server.load('/routes/index.tsx', {
      environment: 'client',
      skip: /^\/@(?:vite|react-refresh)\b|^[^./]/,
    })
    expect(Object.values(client).some(hasRouteHmr)).toBe(true)
  })

  // Stack traces and breakpoints of route files in development.
  test.each(['react', 'solid', 'vue'] as const)(
    'maps the served %s route module to the lines of the route file',
    async (target) => {
      const route = `import { createFileRoute } from '@tanstack/${target}-router'


// comment

export const Route = createFileRoute('/')({
  loader: () => {
    const value = [1, 2, 3].map((n) => n * 2).filter((n) => n > 2)


    throw new Error('MARK_THROW ' + value.length)
  },
})
`
      const server = await routerDevServer({
        pluginOptions: { target, autoCodeSplitting: false },
        files: { 'routes/index.tsx': route },
      })
      const result =
        await server.vite.environments.client.transformRequest(
          '/routes/index.tsx',
        )
      const code = result!.code
      const before = code.slice(0, markerOffset(code, 'MARK_THROW '))
      const line = before.split('\n').length - 1
      const column = before.length - before.lastIndexOf('\n') - 1
      const entry = new SourceMap(result!.map as any).findEntry(
        line,
        column,
      ) as { originalLine: number }
      expect(entry.originalLine + 1).toBe(
        route.slice(0, route.indexOf("'MARK_THROW '")).split('\n').length,
      )
    },
  )
})
