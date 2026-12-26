import * as Vue from 'vue'
import { cleanup, fireEvent, render, screen } from '@testing-library/vue'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
} from '../src'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * Renders `links` in the root route next to `/source/$id`, `/target/$id` and
 * `/visible/$id`. `builds()` counts the destination builds that stringify a
 * search carrying a `build` key, so a reused location does not count.
 */
function setup(links: () => any, initial = '/source/one') {
  const counted = vi.fn(defaultStringifySearch)
  const root = createRootRoute({
    component: () => (
      <>
        {links()}
        <Outlet />
      </>
    ),
  })
  const routes = ['/source/$id', '/target/$id', '/visible/$id'].map((path) =>
    createRoute({ getParentRoute: () => root, path }),
  )
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [initial] }),
    stringifySearch: (search) =>
      'build' in search ? counted(search) : defaultStringifySearch(search),
  })
  render(<RouterProvider router={router} />)
  const go = (id: string, extra?: object) =>
    router.navigate({ to: '/source/$id', params: { id }, ...extra } as any)
  return { router, go, builds: () => counted.mock.calls.length }
}

test('reuses a fixed destination across navigations', async () => {
  const params = { id: 'fixed' }
  const search = { build: 1 }
  const { go, builds } = setup(() => (
    <Link
      to="/target/$id"
      params={params}
      search={search}
      hash="details"
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  expect(link).toHaveAttribute('href', '/target/fixed?build=1#details')
  const initial = builds()

  await go('two')
  await go('three', { hash: 'x' })
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/fixed?build=1#details')
  expect(builds()).toBe(initial)

  await fireEvent.click(link)
  await vi.waitFor(() => expect(link).toHaveAttribute('data-status', 'active'))
})

test('updates when the router gets another rewrite', async () => {
  // Prefixes every URL with a locale.
  const localize = (locale: string) => ({
    input: ({ url }: { url: URL }): undefined => {
      url.pathname = url.pathname.replace(/^\/(en|de)/, '')
    },
    output: ({ url }: { url: URL }): undefined => {
      url.pathname = `/${locale}${url.pathname}`
    },
  })
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Link to="/posts">Posts</Link>
        <Link to="." search={true}>
          This page
        </Link>
      </>
    ),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({ getParentRoute: () => rootRoute, path: '/posts' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/en/posts?page=2'] }),
    rewrite: localize('en'),
  })
  render(<RouterProvider router={router} />)
  const posts = await screen.findByText('Posts')
  const page = screen.getByText('This page')
  expect(posts).toHaveAttribute('href', '/en/posts')
  expect(page).toHaveAttribute('href', '/en/posts?page=2')

  router.update({ rewrite: localize('de') })
  await Vue.nextTick()
  expect(posts).toHaveAttribute('href', '/de/posts')
  expect(page).toHaveAttribute('href', '/de/posts?page=2')
})

test('updates after invalidate when search middleware reads more than the URL', async () => {
  let tenant = 'a'
  const rootRoute = createRootRoute({
    component: () => <Link to="/posts">Posts</Link>,
  })
  const postsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/posts',
    validateSearch: (search: { tenant?: string }) => search,
    search: {
      middlewares: [({ search, next }) => ({ ...next(search), tenant })],
    },
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([postsRoute]),
    history: createMemoryHistory(),
  })
  render(<RouterProvider router={router} />)
  const link = await screen.findByText('Posts')
  expect(link).toHaveAttribute('href', '/posts?tenant=a')

  tenant = 'b'
  await router.invalidate()
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/posts?tenant=b')
})

test('rebuilds on a destination prop change, not a presentation prop change', async () => {
  const id = Vue.ref('one')
  const cls = Vue.ref('a')
  const { go, builds } = setup(() => (
    <Link
      to="/target/$id"
      params={{ id: id.value }}
      search={{ build: 1 }}
      class={cls.value}
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  expect(link).toHaveAttribute('href', '/target/one?build=1')
  id.value = 'two'
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/two?build=1')
  await go('two')
  await Vue.nextTick()
  const settled = builds()
  await go('three')
  await Vue.nextTick()
  expect(builds()).toBe(settled)
  expect(link).toHaveAttribute('href', '/target/two?build=1')
})

test('reactive params and search follow in-place mutations at the next navigation', async () => {
  const params = Vue.reactive({ id: 'one' })
  const search = Vue.reactive({ build: 1 })
  const { go } = setup(() => (
    <Link to="/target/$id" params={params} search={search} data-testid="link" />
  ))
  const link = await screen.findByTestId('link')
  expect(link).toHaveAttribute('href', '/target/one?build=1')
  params.id = 'two'
  search.build = 2
  await go('two')
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/two?build=2')
  params.id = 'three'
  await go('three')
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/three?build=2')
})

test('does not re-read a reactive object nested inside a plain object', async () => {
  // Only the prop value itself is checked for a reactive proxy (one level).
  const filters = Vue.reactive({ page: 1 })
  const params = { id: 'fixed' }
  const search = { build: 1, filters }
  const { go } = setup(() => (
    <Link to="/target/$id" params={params} search={search} data-testid="link" />
  ))
  const link = await screen.findByTestId('link')
  const href = link.getAttribute('href')
  filters.page = 2
  await go('two')
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', href!)
})

test('inherited params and search rebuild on every navigation', async () => {
  const { go } = setup(() => (
    <Link
      to="/target/$id"
      params={true as any}
      search={true as any}
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  expect(link).toHaveAttribute('href', '/target/one')
  await go('two', { search: { page: 2 } })
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/two?page=2')
})

test('masked destinations follow their inputs', async () => {
  const params = Vue.reactive({ id: 'one' })
  const fixed = { id: 'fixed' }
  const mask = { to: '/visible/$id', params }
  const { go } = setup(() => (
    <Link
      to="/target/$id"
      params={fixed}
      mask={mask as any}
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  expect(link).toHaveAttribute('href', '/visible/one')
  params.id = 'two'
  await go('two')
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/visible/two')
})

test('switches a mounted Link between plain and reactive inputs', async () => {
  const live = Vue.ref(false)
  const params = Vue.reactive({ id: 'one' })
  const plain = { id: 'fixed' }
  const { go } = setup(() => (
    <Link
      to="/target/$id"
      params={live.value ? params : plain}
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  expect(link).toHaveAttribute('href', '/target/fixed')
  live.value = true
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/one')
  params.id = 'two'
  await go('two')
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/two')
  live.value = false
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/fixed')
})

test('never mutates frozen caller options', async () => {
  const params = Object.freeze({ id: 'fixed' })
  const search = Object.freeze({ build: 1 })
  const { go } = setup(() => (
    <Link to="/target/$id" params={params} search={search} data-testid="link" />
  ))
  const link = await screen.findByTestId('link')
  await go('two')
  await Vue.nextTick()
  expect(link).toHaveAttribute('href', '/target/fixed?build=1')
  expect(Object.keys(params)).toEqual(['id'])
})

test.each([
  ['inherited state', true],
  ['a state updater', (prev: any) => ({ label: `${prev.label}!` })],
])(
  'a click after a same-href, state-only navigation uses the new state (%s)',
  async (_, state) => {
    const fixed = { id: 'fixed' }
    const { router, go } = setup(() => (
      <Link
        to="/target/$id"
        params={fixed}
        state={state as any}
        data-testid="link"
      />
    ))
    const link = await screen.findByTestId('link')
    await go('one', { state: { label: 'next' } })
    await fireEvent.click(link)
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe('/target/fixed'),
    )
    expect(router.state.location.state).toMatchObject({
      label: state === true ? 'next' : 'next!',
    })
  },
)

test('equal options of a parent that renders again build nothing', async () => {
  const renders = Vue.ref(0)
  const { go, builds } = setup(() => (
    <Link
      to="/target/$id"
      params={{ id: 'fixed' }}
      search={{ build: 1 }}
      activeOptions={{ exact: true }}
      title={`Render ${renders.value}`}
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  await go('two')
  const initial = builds()

  renders.value++
  await Vue.nextTick()
  expect(link).toHaveAttribute('title', 'Render 1')
  expect(link).toHaveAttribute('href', '/target/fixed?build=1')
  expect(builds()).toBe(initial)
})

test('a fixed destination is reused although its active options are reactive', async () => {
  const activeOptions = Vue.reactive({ exact: true, includeSearch: false })
  const search = { build: 1 }
  const { go, builds } = setup(() => (
    <Link
      to="/source"
      search={search}
      activeOptions={activeOptions}
      data-testid="link"
    />
  ))
  const link = await screen.findByTestId('link')
  expect(link).not.toHaveAttribute('data-status')
  const initial = builds()

  await go('two')
  await go('three')
  expect(builds()).toBe(initial)

  activeOptions.exact = false
  await Vue.nextTick()
  expect(link).toHaveAttribute('data-status', 'active')
})

test('a render preload never loads a mix of old options and a new location', async () => {
  const loaded: Array<string> = []
  const id = Vue.ref('one')
  const root = createRootRoute()
  const org = createRoute({
    getParentRoute: () => root,
    path: '/$org',
    component: () => (
      <>
        <Link
          from="/$org"
          to="/$org/posts/$id"
          params={{ id: id.value }}
          preload="render"
          data-testid="link"
        />
        <Outlet />
      </>
    ),
  })
  const post = createRoute({
    getParentRoute: () => org,
    path: '/posts/$id',
    loader: ({ location }) => {
      loaded.push(location.pathname)
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([org.addChildren([post])]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
  })
  render(<RouterProvider router={router} />)
  const link = await screen.findByTestId('link')
  await vi.waitFor(() => expect(loaded).toEqual(['/a/posts/one']))

  id.value = 'two'
  await router.navigate({ to: '/$org', params: { org: 'b' } })
  await vi.waitFor(() => expect(link).toHaveAttribute('href', '/b/posts/two'))
  await vi.waitFor(() => expect(loaded).toContain('/b/posts/two'))
  expect(loaded).not.toContain('/b/posts/one')
})
