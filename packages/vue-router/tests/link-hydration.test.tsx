import * as Vue from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { hydrate } from '@tanstack/router-core/ssr/client'
import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useNavigate,
} from '../src'
import { dehydrateToBootstrap } from './ssr-test-utils'
import type { AnyRouter } from '../src'

afterEach(() => {
  delete window.$_TSR
  vi.restoreAllMocks()
})

/** Mounts the app over the markup of a server, which never sees the hash. */
async function hydrateApp(
  makeRouter: (url: string, isServer: boolean) => AnyRouter,
  path: string,
  hash: string,
) {
  const makeApp = (router: AnyRouter) =>
    Vue.createSSRApp(() => <RouterProvider router={router} />)
  const serverRouter = makeRouter(path, true)
  const container = document.createElement('div')
  document.body.append(container)
  const bootstrap = await dehydrateToBootstrap(serverRouter)
  container.innerHTML = await renderToString(makeApp(serverRouter))
  serverRouter.serverSsr?.cleanup()

  const router = makeRouter(path + hash, false)
  window.$_TSR = bootstrap
  await hydrate(router)
  const app = makeApp(router)
  onTestFinished(() => {
    app.unmount()
    container.remove()
  })
  return { container, router, mount: () => app.mount(container) }
}

test('links that depend on the hash hydrate as rendered on the server and then follow it', async () => {
  const makeRouter = (url: string, isServer: boolean) => {
    const root = createRootRoute({
      component: () => (
        <>
          <Link
            to="/target"
            hash="section"
            activeOptions={{ includeHash: true }}
            activeProps={{ class: 'on' }}
            inactiveProps={{ class: 'off' }}
            data-testid="section"
          >
            {({ isActive }: { isActive: boolean }) => String(isActive)}
          </Link>
          <Link to="/target" hash={true} data-testid="same-hash">
            Same hash
          </Link>
          <Outlet />
        </>
      ),
    })
    return createRouter({
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: '/target' }),
      ]),
      history: createMemoryHistory({ initialEntries: [url] }),
      isServer,
    })
  }
  const { container, mount } = await hydrateApp(
    makeRouter,
    '/target',
    '#section',
  )
  const link = container.querySelector<HTMLElement>('[data-testid="section"]')!
  expect(link).toHaveClass('off')

  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  mount()
  await Vue.nextTick()

  expect(container.querySelector('[data-testid="section"]')).toBe(link)
  expect(link).toHaveClass('on', { exact: true })
  expect(link).toHaveAttribute('aria-current', 'page')
  expect(link).toHaveTextContent('true')
  expect(container.querySelector('[data-testid="same-hash"]')).toHaveAttribute(
    'href',
    '/target#section',
  )
  const messages = [...error.mock.calls, ...warn.mock.calls].map(String)
  expect(messages.filter((message) => /mismatch/i.test(message))).toEqual([])
})

test('a page that a component leaves while it hydrates keeps its links', async () => {
  const makeRouter = (url: string, isServer: boolean) => {
    const root = createRootRoute()
    const from = createRoute({
      getParentRoute: () => root,
      path: '/from',
      component: Vue.defineComponent({
        setup() {
          const navigate = useNavigate()
          Vue.onMounted(() => {
            navigate({ to: '/slow' })
          })
          return () => (
            <Link to="." data-testid="self">
              This page
            </Link>
          )
        },
      }),
    })
    const slow = createRoute({
      getParentRoute: () => root,
      path: '/slow',
      loader: () => new Promise<void>(() => {}),
    })
    return createRouter({
      routeTree: root.addChildren([from, slow]),
      history: createMemoryHistory({ initialEntries: [url] }),
      isServer,
    })
  }
  const { container, mount } = await hydrateApp(makeRouter, '/from', '#section')
  mount()
  await Vue.nextTick()
  await Vue.nextTick()

  expect(container.querySelector('[data-testid="self"]')).toHaveAttribute(
    'href',
    '/from',
  )
})

test('a page that opens after the hydration knows its hash from the start', async () => {
  const states: Array<string | null> = []
  const makeRouter = (url: string, isServer: boolean) => {
    const root = createRootRoute()
    const docs = createRoute({
      getParentRoute: () => root,
      path: '/docs',
      component: Vue.defineComponent({
        setup() {
          const nav = Vue.ref<HTMLElement>()
          const readState = () => {
            const link = nav.value!.querySelector('a')!
            states.push(link.getAttribute('data-status'))
          }
          Vue.onMounted(readState)
          return () => (
            <nav ref={nav}>
              <Link
                to="/docs"
                hash="install"
                activeOptions={{ includeHash: true }}
              >
                Install
              </Link>
            </nav>
          )
        },
      }),
    })
    return createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: '/',
          component: () => <h1>Home</h1>,
        }),
        docs,
      ]),
      history: createMemoryHistory({ initialEntries: [url] }),
      isServer,
    })
  }
  const { container, mount, router } = await hydrateApp(makeRouter, '/', '#top')
  mount()
  await Vue.nextTick()

  await router.navigate({ to: '/docs', hash: 'install' })
  await vi.waitFor(() => expect(container.querySelector('nav')).toBeTruthy())
  expect(states).toEqual(['active'])
})
