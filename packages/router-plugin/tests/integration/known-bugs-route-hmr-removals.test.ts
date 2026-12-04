/** Known route HMR and React Refresh bugs of main (oracle/KNOWN-BUGS.md): an edit shows in place without errors. */
import { describe } from 'vitest'
import { isAppError } from '../route-hmr-page'
import { editRoute, inPlace } from '../route-hmr-edit'
import { test } from '../test'
import type { RouteHmrPageOptions } from '../route-hmr-page'
import type { RouterFixtures } from '../test'

describe('route HMR in a real page', () => {
  const counterRoute = (
    version: string,
    name = 'Page',
    options = '',
  ) => `import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
function ${name}() {
  const [count, setCount] = useState(0)
  return <button onClick={() => setCount(count + 1)}>${name} ${version} count {count}</button>
}
function Failed() {
  return <p>failed ${version}</p>
}
export const Route = createFileRoute('/')({
  component: ${name},
  ${options}
})
`

  const failingRoute = (version: string, errorComponent: boolean) =>
    counterRoute(
      version,
      'Page',
      `${errorComponent ? 'errorComponent: Failed,\n  ' : ''}loader: () => {
    throw new Error('loader failed')
  },`,
    )

  /** Removes the index route's error component; the edit's result once the default error component shows. */
  async function removeErrorComponent(
    openRouteHmrPage: RouterFixtures['openRouteHmrPage'],
    options: Pick<RouteHmrPageOptions, 'bundler' | 'pluginOptions'>,
  ) {
    const app = await openRouteHmrPage({
      ...options,
      files: { 'routes/index.tsx': failingRoute('v1', true) },
      ready: 'failed v1',
    })
    const result = await app.edit(
      { 'routes/index.tsx': failingRoute('v2', false) },
      /^(?!.*failed v).*loader failed/,
    )
    return {
      reloaded: result.reloaded,
      errors: result.errors.filter(
        (error) => !isAppError(error, 'loader failed'),
      ),
    }
  }

  // main: the removed option's split module was served empty and compiled as CommonJS ("require is not defined")
  test('vite: an edit that removes a split option the page loaded applies in place without errors', async ({
    expect,
    openRouteHmrPage,
  }) => {
    expect(
      await removeErrorComponent(openRouteHmrPage, {
        pluginOptions: { autoCodeSplitting: true },
      }),
    ).toEqual(inPlace)
  })

  test.for([
    { bundler: 'vite', autoCodeSplitting: false },
    { bundler: 'rsbuild', autoCodeSplitting: true },
    { bundler: 'rsbuild', autoCodeSplitting: false },
  ] as const)(
    '$bundler: an edit that removes a component option the page loaded applies in place without errors (autoCodeSplitting: $autoCodeSplitting)',
    async ({ bundler, autoCodeSplitting }, { expect, openRouteHmrPage }) => {
      expect(
        await removeErrorComponent(openRouteHmrPage, {
          bundler,
          pluginOptions: { autoCodeSplitting },
        }),
      ).toEqual(inPlace)
    },
  )

  // main: without a refresh runtime the route kept the old component until a reload
  test.for([true, false])(
    'rsbuild without React Refresh: an edit of the route component shows in place (autoCodeSplitting: %s)',
    async (autoCodeSplitting: boolean, { expect, openRouteHmrPage }) => {
      expect(
        await editRoute(openRouteHmrPage, {
          bundler: 'rsbuild',
          reactRefresh: false,
          pluginOptions: { autoCodeSplitting },
          file: 'routes/index.tsx',
          route: (version) => counterRoute(version),
          shows: (version) => `Page ${version} count`,
        }),
      ).toEqual(inPlace)
    },
  )

  const aliasedRoute = (version: string) =>
    `import { createFileRoute } from '@tanstack/react-router'
const MyRoute = createFileRoute('/')({
  loader: () => 'data ${version}',
  component: () => <p>page {MyRoute.useLoaderData()}</p>,
})
export { MyRoute as Route }
`

  // main: the HMR code read `Route`, which is not defined here
  describe.each(['vite', 'rsbuild'] as const)('%s', (bundler) => {
    test('a route exported under another local name is hot-updated in place', async ({
      expect,
      openRouteHmrPage,
    }) => {
      const app = await openRouteHmrPage({
        bundler,
        files: { 'routes/index.tsx': aliasedRoute('v1') },
        ready: 'page data v1',
      })
      if (bundler === 'vite') {
        expect(app.splitOutputs()).toBeGreaterThan(0)
      }
      expect(
        await app.edit(
          { 'routes/index.tsx': aliasedRoute('v2') },
          'page data v2',
        ),
      ).toEqual(inPlace)
    })
  })

  const errorBoundaryRoute = `import { createFileRoute } from '@tanstack/react-router'
import { ErrorBoundary } from 'react-error-boundary'
const errorFallback = () => <p>fallback shown</p>
function Thrower() {
  throw new Error('child failed')
}
export const Route = createFileRoute('/')({
  loader: () => new Promise(() => {}),
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => (
    <ErrorBoundary FallbackComponent={errorFallback}>
      <Thrower />
    </ErrorBoundary>
  ),
  errorComponent: errorFallback,
})
`

  // main: the hoisted component read the lowercase component's old name (ReferenceError)
  test('vite: an inline pending component hoisted before a renamed lowercase component renders it', async ({
    openRouteHmrPage,
  }) => {
    await openRouteHmrPage({
      pluginOptions: { autoCodeSplitting: false },
      files: { 'routes/index.tsx': errorBoundaryRoute },
      ready: 'fallback shown',
    })
  })
})
