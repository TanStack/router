import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/vue'
import { createControlledPromise } from '@tanstack/router-core'
import {
  Body,
  Html,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(cleanup)

test.each([true, false])(
  'SSR respects the route boundary when global capture is disabled (configured: %s)',
  async (configured) => {
    const failure = new Error('render failed')
    const onCatch = vi.fn()
    const appError = vi.fn()
    const root = createRootRoute({
      errorComponent: configured ? () => <p>Fallback</p> : undefined,
      onCatch,
      component: () => {
        throw failure
      },
    })
    const router = createRouter({
      routeTree: root,
      history: createMemoryHistory(),
      disableGlobalCatchBoundary: true,
      isServer: true,
    })
    await router.load()
    const app = Vue.createSSRApp(() => <RouterProvider router={router} />)
    app.config.errorHandler = appError
    await renderToString(app)
    expect(onCatch).toHaveBeenCalledTimes(configured ? 1 : 0)
    expect(appError).toHaveBeenCalledTimes(configured ? 0 : 1)
    expect((configured ? onCatch : appError).mock.calls[0]?.[0]).toBe(failure)
  },
)

test('a hidden nested outlet stays hidden while its child loads', async () => {
  const gate = createControlledPromise<void>()
  const root = createRootRoute()
  const layout = createRoute({
    getParentRoute: () => root,
    path: '/layout',
    component: () => Vue.withDirectives(Vue.h(Outlet), [[Vue.vShow, false]]),
  })
  const child = createRoute({
    getParentRoute: () => layout,
    path: 'child',
    pendingMs: 0,
    pendingMinMs: 0,
    pendingComponent: () => <p>Loading</p>,
    loader: () => gate,
    component: () => <p>Ready</p>,
  })
  const router = createRouter({
    routeTree: root.addChildren([layout.addChildren([child])]),
    history: createMemoryHistory({ initialEntries: ['/layout/child'] }),
  })
  const app = render(<RouterProvider router={router} />)
  try {
    expect(await app.findByText('Loading')).not.toBeVisible()
  } finally {
    gate.resolve()
  }
  expect(await app.findByText('Ready')).not.toBeVisible()
})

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

test.each([
  { source: 'child', shell: true },
  { source: 'root', shell: true },
  { source: 'child', shell: false },
])(
  'keeps scroll restoration inside the document when the $source fails (shell: $shell)',
  async ({ source, shell }) => {
    const fail = () => {
      throw new Error('load failed')
    }
    const defaultOnCatch = vi.fn()
    const Shell = Vue.defineComponent({
      setup(_, { slots }) {
        return () => (
          <Html>
            <Body>{slots.default?.()}</Body>
          </Html>
        )
      },
    })
    const fallback = () => <p>Root fallback</p>
    const Layout = () => (
      <main>
        <Outlet />
      </main>
    )
    const root = createRootRoute({
      shellComponent: shell ? Shell : undefined,
      loader: source === 'child' ? undefined : fail,
      component: shell ? Layout : undefined,
      errorComponent: shell ? fallback : () => <Shell>{fallback()}</Shell>,
    })
    const child = createRoute({
      getParentRoute: () => root,
      path: '/',
      errorComponent: false,
      loader: source === 'child' ? fail : undefined,
    })
    const router = createRouter({
      routeTree: root.addChildren([child]),
      history: createMemoryHistory(),
      defaultOnCatch,
      scrollRestoration: true,
      ssr: { nonce: 'test-nonce' },
      isServer: true,
    })
    await router.load()
    let html: string
    vi.stubGlobal('window', undefined)
    try {
      html = await renderToString(
        Vue.createSSRApp(() => <RouterProvider router={router} />),
      )
    } finally {
      vi.unstubAllGlobals()
    }
    expect(html.startsWith('<html>')).toBe(true)
    expect(defaultOnCatch).not.toHaveBeenCalled()
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const content = doc.querySelector('#__app p')
    expect(content?.textContent).toBe('Root fallback')
    if (shell && source === 'child') {
      expect(content?.closest('main')).not.toBeNull()
    } else {
      expect(doc.querySelector('main')).toBeNull()
    }
    const scripts = doc.querySelectorAll(
      shell ? 'body script' : 'body > script',
    )
    expect(scripts).toHaveLength(1)
    expect(scripts[0]?.getAttribute('nonce')).toBe('test-nonce')
    expect(scripts[0]?.textContent).toContain('document.currentScript.remove()')
  },
)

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
    }
  },
)
