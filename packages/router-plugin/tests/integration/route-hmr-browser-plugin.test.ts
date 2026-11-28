/**
 * Route HMR with the router plugin configured in its supported ways, and for the route files it recognises: what
 * the page shows after an edit.
 */
import { describe, it } from 'vitest'
import { expectEditShownOrReportedFallback } from '../route-hmr-page'
import { openRouteHmrPage } from '../serial'
import type { RouteHmrPageOptions } from '../route-hmr-page'

const inPlace = { reloaded: false, errors: [] }

const indexRoute = (target: 'react' | 'solid', version: string) =>
  `import { createFileRoute } from '@tanstack/${target}-router'
export const Route = createFileRoute('/')({
  loader: () => 'data ${version}',
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <p>page ${version} {${target === 'solid' ? 'data()' : 'data'}}</p>
}
`

const tsrConfig = (target: 'react' | 'solid') =>
  JSON.stringify({
    target,
    routesDirectory: './routes',
    generatedRouteTree: './routeTree.gen.ts',
    autoCodeSplitting: false,
  })

describe('the router plugin configured with', () => {
  const rows: Array<{
    name: string
    target?: 'react' | 'solid'
    options: Partial<RouteHmrPageOptions>
  }> = [
    {
      // the excluded environment: pages/route-hmr.test.ts
      name: 'plugin.vite.environmentName naming the client (vite)',
      options: {
        pluginOptions: {
          autoCodeSplitting: false,
          plugin: { vite: { environmentName: 'client' } },
        },
      },
    },
    {
      name: 'its options given as a function (vite, solid)',
      target: 'solid',
      options: {
        pluginOptions: { autoCodeSplitting: false },
        pluginOptionsAsFunction: true,
      },
    },
    ...(['react', 'solid'] as const).map((target) => ({
      name: `no options, reading tsr.config.json (vite, ${target})`,
      target,
      options: {
        pluginOptions: null,
        files: { 'tsr.config.json': tsrConfig(target) },
      },
    })),
    {
      name: 'the Rspack entry (rsbuild)',
      options: { bundler: 'rsbuild', pluginOptions: {} },
    },
  ]

  it.for(rows)(
    '$name applies an edit of a route file in place',
    async ({ target = 'react', options }, { expect }) => {
      const app = await openRouteHmrPage({
        ...options,
        target,
        files: {
          ...options.files,
          'routes/index.tsx': indexRoute(target, 'v1'),
        },
        ready: 'page v1 data v1',
      })
      expect(
        await app.edit(
          { 'routes/index.tsx': indexRoute(target, 'v2') },
          'page v2 data v2',
        ),
      ).toEqual(inPlace)
    },
  )
})

describe('vite: an edited root route created with', () => {
  it.for([
    'createRootRoute({',
    'createRootRoute ({',
    'createRootRouteWithContext()({',
    'createRootRouteWithContext<{ user: string }>()({',
    'createRootRouteWithContext <{ user: string }>()({',
  ])('`%s` shows in place', async (call: string, { expect }) => {
    const root = (version: string) =>
      `import { createRootRoute, createRootRouteWithContext } from '@tanstack/react-router'
export const Route = ${call}
  loader: () => 'data ${version}',
  component: () => <p>root ${version} {Route.useLoaderData()}</p>,
})
`
    const app = await openRouteHmrPage({
      files: { 'routes/__root.tsx': root('v1') },
      ready: 'root v1 data v1',
    })
    expect(
      await app.edit({ 'routes/__root.tsx': root('v2') }, 'root v2 data v2'),
    ).toEqual(inPlace)
  })
})

// A route created inside a function of the route file (SPEC J2.10, J2.8): an edit shows without errors, in place
// or, with a warning naming the file, after a reload; a warning never excuses an edit that does not show (G10).
describe.each(['vite', 'rsbuild'] as const)(
  '%s: an edit of a route created inside',
  (bundler) => {
    const factoryRoutes = {
      helper: (version: string) =>
        `import { createFileRoute } from '@tanstack/react-router'
function makeRoute() {
  return createFileRoute('/')({
    loader: () => 'data ${version}',
    component: () => <p>helper ${version} {Route.useLoaderData()}</p>,
  })
}
export const Route = makeRoute()
`,
      iife: (version: string) =>
        `import { createFileRoute } from '@tanstack/react-router'
export const Route = (() =>
  createFileRoute('/')({
    loader: () => 'data ${version}',
    component: () => <p>iife ${version} {Route.useLoaderData()}</p>,
  }))()
`,
      'iife-module': (version: string) =>
        `import { createFileRoute } from '@tanstack/react-router'
function Made() {
  return <p>iife-module ${version} {Route.useLoaderData()}</p>
}
export const Route = (() =>
  createFileRoute('/')({ loader: () => 'data ${version}', component: Made }))()
`,
    }

    it.for(
      Object.keys(factoryRoutes).flatMap((shape) =>
        [true, false].map((autoCodeSplitting) => ({
          shape,
          autoCodeSplitting,
        })),
      ),
    )(
      '$shape shows (autoCodeSplitting: $autoCodeSplitting)',
      async ({ shape, autoCodeSplitting }) => {
        const route = factoryRoutes[shape as keyof typeof factoryRoutes]
        const app = await openRouteHmrPage({
          bundler,
          pluginOptions: { autoCodeSplitting },
          files: { 'routes/index.tsx': route('v1') },
          ready: `${shape} v1 data v1`,
        })
        await expectEditShownOrReportedFallback(
          app,
          { 'routes/index.tsx': route('v2') },
          `${shape} v2 data v2`,
          'routes/index.tsx',
        )
      },
    )
  },
)
