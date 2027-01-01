import * as Vue from 'vue'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Link,
  Outlet,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useNavigate,
} from '../src'
import { hydrateApp } from './ssr-test-utils'

afterEach(() => {
  delete window.$_TSR
  vi.restoreAllMocks()
})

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
    '/target#section',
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

test.each([
  {
    name: 'a shell',
    options: { isShell: true },
    url: '/about#section',
    active: ['about'],
    next: '/about?page=2#section',
  },
  {
    name: 'a prerendered page',
    options: { isPrerendering: true },
    url: '/?page=2',
    active: ['any hash'],
    next: '/?page=3',
  },
  {
    name: 'a page with a hash',
    options: {},
    url: '/#section',
    active: ['home', 'any hash'],
    next: '/?page=2#section',
  },
])(
  'the links of $name follow the URL that it is used for',
  async ({ options, url, active, next }) => {
    const makeRouter = (initialUrl: string, isServer: boolean) => {
      const state = ({ isActive }: { isActive: boolean }) => (
        <span>{isActive ? 'active' : 'inactive'}</span>
      )
      const root = createRootRoute({
        validateSearch: (search: { page?: number }) => search,
        component: () => (
          <>
            <Link to="/" activeOptions={{ exact: true }} data-testid="home">
              {state}
            </Link>
            <Link to="/about" data-testid="about">
              {state}
            </Link>
            <Link
              to="/"
              hash
              activeOptions={{
                exact: true,
                includeHash: true,
                includeSearch: false,
              }}
              data-testid="any hash"
            >
              {state}
            </Link>
            <Link
              to="."
              search={({ page = 1 }: { page?: number }) => ({ page: page + 1 })}
              hash
              data-testid="next"
            >
              Next
            </Link>
            <Outlet />
          </>
        ),
      })
      const page = (path: string) =>
        createRoute({
          getParentRoute: () => root,
          path,
          component: () => <p>{path}</p>,
        })
      return createRouter({
        routeTree: root.addChildren([page('/'), page('/about')]),
        history: createMemoryHistory({ initialEntries: [initialUrl] }),
        isServer,
        ...(isServer && options),
      })
    }
    const { container, mount } = await hydrateApp(makeRouter, '/', url)
    const link = (id: string) =>
      container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
    const names = ['home', 'about', 'any hash']
    const links = names.map(link)
    const expectActive = (expected: Array<string>) => {
      names.forEach((name, i) => {
        const isActive = expected.includes(name)
        expect(link(name)).toBe(links[i])
        expect(links[i]!.textContent).toBe(isActive ? 'active' : 'inactive')
        expect(links[i]!.getAttribute('aria-current')).toBe(
          isActive ? 'page' : null,
        )
        expect(links[i]!.className).toBe(isActive ? 'active' : '')
      })
    }
    expectActive(['home', 'any hash'])
    expect(link('next')).toHaveAttribute('href', '/?page=2')

    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mount()
    await Vue.nextTick()

    expectActive(active)
    expect(link('next')).toHaveAttribute('href', next)
    const messages = [...error.mock.calls, ...warn.mock.calls].map(String)
    expect(messages.filter((message) => /mismatch/i.test(message))).toEqual([])
  },
)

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
  const { container, mount } = await hydrateApp(
    makeRouter,
    '/from',
    '/from#section',
  )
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
  const { container, mount, router } = await hydrateApp(
    makeRouter,
    '/',
    '/#top',
  )
  mount()
  await Vue.nextTick()

  await router.navigate({ to: '/docs', hash: 'install' })
  await vi.waitFor(() => expect(container.querySelector('nav')).toBeTruthy())
  expect(states).toEqual(['active'])
})
