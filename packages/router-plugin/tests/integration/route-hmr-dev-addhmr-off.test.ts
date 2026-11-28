/**
 * A dev server compiling with `addHmr: false` applies no route HMR (SPEC J3.7): an edit of a loaded route is not
 * applied in place, so the page reloads; with `addHmr: true` the same edit applies in place. On Vite, Rsbuild and
 * webpack's dev server.
 */
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { describe, expect, it } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import {
  hmrSyncInitScript,
  hmrSyncModule,
  settlePage,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { entryFile, loadRoute, probeFile } from '../route-app'
import { routeShapes } from '../production-bundle'
import { openRouteHmrPage, openWebpackHmrPage } from '../serial'
import type { TargetFramework } from '../route-app'

/**
 * Edits the loaded route file to add `staticData`; once the page settled (`settlePage`: a reload an accept's
 * `invalidate()` causes comes after the update applied), whether it reloaded and the live route got the option.
 */
async function editWhileLoaded(
  route: string,
  options: { targetFramework?: TargetFramework; hmr: boolean },
) {
  const app = await loadRoute(route, {
    targetFramework: options.targetFramework,
    hmr: options.hmr,
    fresh: true,
    files: { 'hmr-sync.ts': hmrSyncModule },
  })
  const split = await app.isLazy('component')
  const page = await closeAtEnd(() =>
    openPage(new URL('/__plugin-host__/page.html', app.host.dev.url).href, {
      initScript: hmrSyncInitScript('/hmr-sync.ts'),
    }),
  )
  const inFlight = trackRequests(page)
  await page.page.evaluate(`(async () => {
  const probe = await import('/${probeFile}')
  const entry = await import('/${entryFile}')
  const { Route } = entry.route
  for (const option of ['component', 'errorComponent', 'pendingComponent', 'notFoundComponent', 'loader']) {
    await probe.trigger(Route, option)
  }
  const { routeTree } = await import('/routeTree.gen.ts')
  window.__router = probe.createRouter({
    routeTree,
    history: probe.createMemoryHistory({ initialEntries: ['/'] }),
  })
  await window.__router.load()
})()`)
  const edited = route.replace('({', '({ staticData: { edited: true },')
  expect(edited).not.toBe(route)
  await settlePage(app.host.dev, page, inFlight)
  const consoleBefore = page.console.length
  await app.host.edit({ 'route.tsx': edited })
  await settlePage(app.host.dev, page, inFlight)
  const editedInPlace = () =>
    page.page.evaluate<boolean>(
      `Object.values(window.__router?.routesById ?? {}).some((route) => route.options.staticData?.edited === true)`,
    )
  const reloaded = page.loads() > 1
  const inPlace = !reloaded && (await editedInPlace())
  const shown =
    reloaded ||
    inPlace ||
    page.console
      .slice(consoleBefore)
      .some((line) => line.includes('[vite] hot updated'))
  return { shown, reloaded, inPlace, split, page, app }
}

describe('a dev server with addHmr: false', () => {
  it.each(routeShapes)(
    'applies no route HMR to an edit ($name)',
    async ({ route, targetFramework }) => {
      const { shown, inPlace, page, app } = await editWhileLoaded(route, {
        targetFramework,
        hmr: false,
      })
      expect(shown, 'the edit showed (a reload or a refresh)').toBe(true)
      expect(
        inPlace,
        [
          ...page.console,
          JSON.stringify(
            app.host.dev.hmr.map((message) => [message.type, message.paths]),
          ),
        ].join('\n'),
      ).toBe(false)
    },
  )
})

it('a dev server with addHmr: true applies the same edit in place (a split route)', async () => {
  const { shown, reloaded, inPlace, split } = await editWhileLoaded(
    routeShapes[0]!.route,
    { hmr: true },
  )
  expect({ shown, reloaded, inPlace, split }).toEqual({
    shown: true,
    reloaded: false,
    inPlace: true,
    split: true,
  })
})

// with route HMR it applies in place: route-hmr-browser-plugin.test.ts "the Rspack entry (rsbuild)"
it('an Rsbuild dev server with addHmr: false applies no route HMR to an edit', async () => {
  const route = (version: string) =>
    `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  loader: () => 'data ${version}',
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <p>page ${version} {data}</p>
}
`
  const app = await openRouteHmrPage({
    bundler: 'rsbuild',
    pluginOptions: { codeSplittingOptions: { addHmr: false } },
    files: { 'routes/index.tsx': route('v1') },
    ready: 'page v1 data v1',
  })
  expect(
    await app.edit({ 'routes/index.tsx': route('v2') }, 'page v2 data v2'),
  ).toEqual({ reloaded: true, errors: [] })
})

// The edit changes the loader only: without a refresh runtime a component edit would not tell the two apart.
describe('a webpack dev server', () => {
  const route = (version: string) =>
    `import { createElement } from 'react'
import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  loader: () => 'data ${version}',
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return createElement('p', null, 'page ', data)
}
`

  it('with addHmr: false applies no route HMR to an edit', async () => {
    const app = await openWebpackHmrPage({
      pluginOptions: { codeSplittingOptions: { addHmr: false } },
      files: { 'routes/index.ts': route('v1') },
      ready: 'page data v1',
    })
    expect(
      await app.edit({ 'routes/index.ts': route('v2') }, 'page data v2'),
    ).toEqual({ reloaded: true, errors: [] })
  })

  it('with route HMR applies the same edit in place', async () => {
    const app = await openWebpackHmrPage({
      files: { 'routes/index.ts': route('v1') },
      ready: 'page data v1',
    })
    expect(
      await app.edit({ 'routes/index.ts': route('v2') }, 'page data v2'),
    ).toEqual({ reloaded: false, errors: [] })
  })
})
