import * as Solid from 'solid-js'
import { hydrate as hydrateApp } from 'solid-js/web'
import { afterEach, expect, test, vi } from 'vitest'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { attachRouterServerSsrUtils } from '@tanstack/router-core/ssr/server'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useLinkProps,
} from '../src'
import type { AnyRouter } from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  delete window.$_TSR
  delete (window as { $R?: unknown }).$R
  delete (window as { _$HY?: unknown })._$HY
  document.body.innerHTML = ''
})

/** Runs the scripts of the document that a server renders. */
async function openDocument(router: AnyRouter) {
  attachRouterServerSsrUtils({ router, manifest: undefined })
  await router.load()
  await router.serverSsr!.dehydrate()
  const currentScript = vi.spyOn(document, 'currentScript', 'get')
  for (const { children } of router.serverSsr!.takeInitialHydrationScriptTags()!
    .before) {
    currentScript.mockReturnValue(document.createElement('script'))
    new Function(children!)()
  }
  router.serverSsr!.cleanup()
  // What `generateHydrationScript()` adds.
  Object.assign(window, {
    _$HY: { events: [], completed: new WeakSet(), r: {}, fe() {} },
  })
}

test.each([
  {
    name: 'a shell',
    options: { isShell: true },
    url: '/about#section',
    hydrated: 'home inactive, about active, next /about?page=2#section',
  },
  {
    name: 'a prerendered page',
    options: { isPrerendering: true },
    url: '/?page=2',
    hydrated: 'home inactive, about inactive, next /?page=3',
  },
  {
    name: 'a page with a hash',
    options: {},
    url: '/#section',
    hydrated: 'home active, about inactive, next /?page=2#section',
  },
])(
  'the links of $name start as on the server and then follow the URL',
  async ({ options, url, hydrated }) => {
    const readers: Array<() => string> = []
    const states: Array<string> = []
    function Links() {
      const home: Record<string, any> = useLinkProps({
        to: '/',
        activeOptions: { exact: true },
      })
      const about: Record<string, any> = useLinkProps({ to: '/about' })
      const next = useLinkProps({
        to: '.',
        search: ({ page = 1 }: { page?: number }) => ({ page: page + 1 }),
        hash: true,
      } as any)
      const state = (link: Record<string, any>) =>
        link['data-status'] ?? 'inactive'
      const read = () =>
        `home ${state(home)}, about ${state(about)}, next ${next.href}`
      readers.push(read)
      expect(Solid.sharedConfig.context).toBeTruthy()
      states.push(read())
      return null
    }
    const makeRouter = (
      initialUrl: string,
      serverOptions?: { isServer: boolean },
    ) => {
      const root = createRootRoute({
        validateSearch: (search: { page?: number }) => search,
        // Outside of every route, and in a route.
        shellComponent: (props) => (
          <>
            <Links />
            {props.children}
          </>
        ),
        component: () => (
          <>
            <Links />
            <Outlet />
          </>
        ),
      })
      const page = (path: string) =>
        createRoute({
          getParentRoute: () => root,
          path,
          component: () => null,
        })
      return createRouter({
        routeTree: root.addChildren([page('/'), page('/about')]),
        history: createMemoryHistory({ initialEntries: [initialUrl] }),
        ...serverOptions,
      })
    }
    await openDocument(makeRouter('/', { isServer: true, ...options }))
    const router = makeRouter(url)
    await hydrate(router)
    const dispose = hydrateApp(
      () => <RouterProvider router={router} />,
      document.body,
    )
    await new Promise((resolve) => setTimeout(resolve))

    const rendered = 'home active, about inactive, next /?page=2'
    expect(states).toEqual([rendered, rendered])
    expect(readers.map((read) => read())).toEqual([hydrated, hydrated])
    dispose()
  },
)
