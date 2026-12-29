import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/vue'
import { storageKey } from '@tanstack/router-core'
import {
  HeadContent,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(cleanup)

test('SSR keeps the error of a route also used as the legacy fallback', async () => {
  const root = createRootRoute()
  const fallback = createRoute({
    getParentRoute: () => root,
    path: '/404',
    beforeLoad: () => {
      throw new Error('Guard failed')
    },
    errorComponent: () => <p>Guard failed</p>,
    pendingComponent: () => <p>Loading</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([fallback]),
    notFoundRoute: fallback,
    history: createMemoryHistory({ initialEntries: ['/404/extra'] }),
    isServer: true,
  })
  await router.load()
  const html = await renderToString(
    Vue.createSSRApp(() => <RouterProvider router={router} />),
  )
  expect(html).toContain('Guard failed')
})

function createTestRouter(
  scrollRestoration: boolean | (() => boolean),
  isServer = false,
) {
  const revision = Vue.ref(0)
  const mounted = vi.fn()
  const Child = Vue.defineComponent({
    setup() {
      const count = Vue.ref(0)
      Vue.onMounted(mounted)
      return () => <button onClick={() => count.value++}>{count.value}</button>
    },
  })
  const Shell = Vue.defineComponent({
    setup(_, { slots }) {
      return () => (
        <div data-testid="shell" data-revision={revision.value}>
          {slots.default?.()}
        </div>
      )
    },
  })
  const root = createRootRoute({
    shellComponent: Shell,
    component: () => (
      <main>
        <Outlet />
      </main>
    ),
  })
  const child = createRoute({
    getParentRoute: () => root,
    path: '/child',
    component: Child,
  })
  const router = createRouter({
    routeTree: root.addChildren([child]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer,
    scrollRestoration,
    ssr: { nonce: 'test-nonce' },
  })
  return { router, revision, mounted }
}

test.each([false, true])(
  'preserves root child state through shell updates (scroll restoration: %s)',
  async (scrollRestoration) => {
    const { router, revision, mounted } = createTestRouter(scrollRestoration)
    const app = render(<RouterProvider router={router} />)
    const button = await app.findByRole('button')

    await fireEvent.click(button)
    revision.value++
    router.update({ scrollRestoration: !scrollRestoration })
    await router.invalidate()
    await Vue.nextTick()

    expect(app.getByRole('button')).toBe(button)
    expect(button).toHaveTextContent('1')
    expect(mounted).toHaveBeenCalledOnce()
    expect(app.getByTestId('shell')).toHaveAttribute('data-revision', '1')
  },
)

test.each([
  ['disabled', false, false],
  ['enabled', true, true],
  ['skipped by selector', (): boolean => false, false],
  ['enabled by selector', (): boolean => true, true],
] as const)(
  'renders root child content and the restoration script on the server (%s)',
  async (_, scrollRestoration, hasScript) => {
    const { router } = createTestRouter(scrollRestoration, true)
    await router.load()
    const html = await renderToString(
      Vue.createSSRApp(() => <RouterProvider router={router} />),
    )
    const container = document.createElement('div')
    container.innerHTML = html

    expect(container.querySelector('main > button')).toHaveTextContent('0')
    const scripts = container.querySelectorAll('main > script')
    expect(scripts).toHaveLength(hasScript ? 1 : 0)
    if (hasScript) {
      expect(scripts[0]).toHaveAttribute('nonce', 'test-nonce')
      expect(scripts[0]?.textContent).toContain(
        'document.currentScript.remove()',
      )
      // Script must be emitted before child route content to avoid paint flash.
      const scriptIdx = html.indexOf(storageKey)
      const buttonIdx = html.indexOf('<button')
      expect(scriptIdx).toBeGreaterThan(-1)
      expect(scriptIdx).toBeLessThan(buttonIdx)
    }
  },
)

test('emits scroll restoration script once in HeadContent before body content', async () => {
  const root = createRootRoute({
    component: () => (
      <html>
        <head>
          <HeadContent />
        </head>
        <body>
          <header>Vue Header</header>
          <main>
            <Outlet />
          </main>
        </body>
      </html>
    ),
  })
  const child = createRoute({
    getParentRoute: () => root,
    path: '/child',
    component: () => <article>Vue Body Content</article>,
  })
  const router = createRouter({
    routeTree: root.addChildren([child]),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
    scrollRestoration: true,
    ssr: { nonce: 'vue-nonce' },
  })
  await router.load()
  const html = await renderToString(
    Vue.createSSRApp(() => <RouterProvider router={router} />),
  )

  const matches = html.match(new RegExp(storageKey, 'g')) ?? []
  expect(matches).toHaveLength(1)

  const scriptIdx = html.indexOf(storageKey)
  const headCloseIdx = html.indexOf('</head>')
  const bodyIdx = html.indexOf('Vue Body Content')

  expect(scriptIdx).toBeGreaterThan(-1)
  expect(scriptIdx).toBeLessThan(headCloseIdx)
  expect(scriptIdx).toBeLessThan(bodyIdx)
  expect(html).toContain('nonce="vue-nonce"')
})

test('deduplicates bi-directionally when Outlet renders before HeadContent or HeadContent is duplicated', async () => {
  for (const renderLayout of [
    () => (
      <div>
        <main>
          <Outlet />
        </main>
        <HeadContent />
      </div>
    ),
    () => (
      <html>
        <head>
          <HeadContent />
          <HeadContent />
        </head>
        <body>
          <Outlet />
        </body>
      </html>
    ),
  ]) {
    const root = createRootRoute({
      component: renderLayout,
    })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/child',
      component: () => <article>Vue Deduplicated</article>,
    })
    const router = createRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory({ initialEntries: ['/child'] }),
      isServer: true,
      scrollRestoration: true,
    })
    await router.load()

    const html = await renderToString(
      Vue.createSSRApp(() => <RouterProvider router={router} />),
    )
    const matches = html.match(new RegExp(storageKey, 'g')) ?? []
    expect(matches).toHaveLength(1)
  }
})

test('hydrates fallback Match without HeadContent cleanly and preserves pre-hydration uncontrolled input DOM node', async () => {
  const createTree = () => {
    const root = createRootRoute({
      component: () => (
        <main>
          <Outlet />
        </main>
      ),
    })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/child',
      component: () => (
        <section>
          <input data-testid="pre-hydration-input" type="text" />
        </section>
      ),
    })
    return root.addChildren([child])
  }

  const serverRouter = createRouter({
    routeTree: createTree(),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    isServer: true,
    scrollRestoration: true,
  })
  await serverRouter.load()

  const html = await renderToString(
    Vue.createSSRApp(() => <RouterProvider router={serverRouter} />),
  )

  const container = document.createElement('div')
  container.innerHTML = html
  document.body.append(container)

  const ssrScript = container.querySelector('main > script')
  expect(ssrScript).not.toBeNull()
  // Simulate browser parsing executing the self-removing inline script before hydration.
  ssrScript!.remove()

  const preHydrationInput = container.querySelector<HTMLInputElement>(
    '[data-testid="pre-hydration-input"]',
  )
  expect(preHydrationInput).not.toBeNull()
  preHydrationInput!.value = 'typed-before-hydration'

  const clientRouter = createRouter({
    routeTree: createTree(),
    history: createMemoryHistory({ initialEntries: ['/child'] }),
    scrollRestoration: true,
  })
  clientRouter.ssr = { manifest: { routes: {} } }
  await clientRouter.load()

  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const app = Vue.createSSRApp(() => <RouterProvider router={clientRouter} />)

  try {
    app.mount(container)
    await Vue.nextTick()

    expect(warnSpy).not.toHaveBeenCalled()
    expect(errorSpy).not.toHaveBeenCalled()
    const hydratedInput = container.querySelector<HTMLInputElement>(
      '[data-testid="pre-hydration-input"]',
    )
    expect(hydratedInput).toBe(preHydrationInput)
    expect(hydratedInput?.value).toBe('typed-before-hydration')
  } finally {
    app.unmount()
    container.remove()
    warnSpy.mockRestore()
    errorSpy.mockRestore()
  }
})
