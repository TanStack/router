import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import {
  Link as LegacyLink,
  RouterContextProvider,
  RouterProvider,
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  retainSearchParams,
} from '../src'
import { Link, activeLink, customActiveLink } from '../src/future'
import { focus, mount, preloadPlan } from '../src/triggers'

afterEach(cleanup)

async function setup(initial: string, isServer = false) {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: 'posts' }),
      createRoute({ getParentRoute: () => root, path: 'posts/$id' }),
    ]),
    history: createMemoryHistory({ initialEntries: [initial] }),
    isServer,
  })
  await router.load()
  return router
}

test('plain, page and section links share a reactive destination without sharing active status', async () => {
  const router = await setup('/posts/1')
  const page = activeLink({
    exact: true,
    activeProps: { className: 'current', style: { color: 'red' } },
    inactiveProps: { className: 'other' },
  })
  const section = customActiveLink({
    match: ({ current, next }) =>
      current.pathname.startsWith(`${next.pathname}/`),
    activeProps: { 'data-expanded': true },
  })
  render(
    <RouterContextProvider router={router}>
      <Link to=".">Plain</Link>
      <Link to="/posts" active={activeLink()}>
        Parent
      </Link>
      <Link to="/posts" active={section}>
        {({ isActive }) => (isActive ? 'Open' : 'Closed')}
      </Link>
      {['1', '2'].map((id) => (
        <Link
          key={id}
          to="/posts/$id"
          params={{ id }}
          active={page}
          className="item"
          style={{ fontWeight: 600 }}
        >
          {id}
        </Link>
      ))}
    </RouterContextProvider>,
  )
  const plain = screen.getByText('Plain')
  expect(plain).toHaveAttribute('href', '/posts/1')
  expect(plain).not.toHaveAttribute('data-status')
  for (const label of ['Open', 'Parent']) {
    expect(screen.getByText(label)).toHaveAttribute('data-status', 'active')
    expect(screen.getByText(label)).not.toHaveAttribute('aria-current')
  }
  expect(screen.getByText('Open')).toHaveAttribute('data-expanded', 'true')
  const first = screen.getByText('1')
  expect(first).toHaveAttribute('aria-current', 'page')
  expect(first).toHaveClass('item', 'current')
  expect(first.style.color).toBe('red')
  expect(first.style.fontWeight).toBe('600')
  await act(async () => {
    fireEvent.click(screen.getByText('2'))
  })
  expect(plain).toHaveAttribute('href', '/posts/2')
  expect(first).toHaveClass('item', 'other')
  expect(first).not.toHaveAttribute('aria-current')
  expect(screen.getByText('2')).toHaveAttribute('aria-current', 'page')
})

test('equivalent destinations and active rules skip rendering but changed search updates the host', async () => {
  const router = await setup('/posts/1?page=1')
  const renders = vi.fn()
  const Host = React.forwardRef<
    HTMLAnchorElement,
    React.ComponentPropsWithoutRef<'a'>
  >((props, ref) => {
    renders()
    return <a {...props} ref={ref} />
  })
  const ref = React.createRef<HTMLAnchorElement>()
  const app = (clear: boolean) => (
    <RouterContextProvider router={router}>
      <Link
        as={Host}
        ref={ref}
        to="/posts/$id"
        params={{ id: '1' }}
        search={clear ? { page: undefined } : { page: 1 }}
        active={activeLink({
          exact: true,
          activeProps: { className: 'selected' },
        })}
      >
        Post
      </Link>
    </RouterContextProvider>
  )
  const view = render(app(false))
  view.rerender(app(false))
  expect(renders).toHaveBeenCalledOnce()
  expect(ref.current).toHaveClass('selected')
  view.rerender(app(true))
  expect(ref.current).toHaveAttribute('href', '/posts/1')
  expect(ref.current).not.toHaveClass('selected')
  view.unmount()
  expect(ref.current).toBeNull()
})

test('changing the key cleared by an explicit undefined updates the href', async () => {
  const root = createRootRoute({
    search: { middlewares: [retainSearchParams(true)] },
  })
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/?page=2&sort=name'] }),
  })
  await router.load()
  const app = (key: string) => (
    <RouterContextProvider router={router}>
      <Link to="." search={{ [key]: undefined }}>
        Filter
      </Link>
    </RouterContextProvider>
  )
  const view = render(app('page'))
  expect(screen.getByText('Filter')).toHaveAttribute('href', '/?sort=name')
  view.rerender(app('sort'))
  expect(screen.getByText('Filter')).toHaveAttribute('href', '/?page=2')
  const nested = (filter: Record<string, number | undefined>) => (
    <RouterContextProvider router={router}>
      <Link to="." search={{ filter }}>
        Filter
      </Link>
    </RouterContextProvider>
  )
  view.rerender(nested({ page: 1 }))
  const current = screen.getByText('Filter').getAttribute('href')
  view.rerender(nested({ sort: undefined }))
  expect(screen.getByText('Filter').getAttribute('href')).not.toBe(current)
})

test('a route mounting its first Link during departure keeps its presented location', async () => {
  const gate = createControlledPromise<void>()
  const root = createRootRoute()
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/a'] }),
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: 'a', component: Page }),
      createRoute({
        getParentRoute: () => root,
        path: 'b',
        loader: () => gate,
        component: () => <Link to=".">Arrived</Link>,
      }),
      createRoute({
        getParentRoute: () => root,
        path: 'c',
        loader: () => gate,
        component: () => <Link to=".">Arrived</Link>,
      }),
    ]),
  })
  function Page() {
    const [show, setShow] = React.useState(0)
    return (
      <>
        <button onClick={() => setShow((n) => n + 1)}>Show</button>
        {show > 0 && (
          <Link
            to="."
            hash={show > 1 ? 'more' : undefined}
            active={activeLink({ exact: true })}
          >
            Here
          </Link>
        )}
      </>
    )
  }
  render(<RouterProvider router={router} />)
  const show = await screen.findByText('Show')
  await act(async () => {
    void router.navigate({ to: '/b' })
  })
  try {
    expect(router.state.location.pathname).toBe('/b')
    fireEvent.click(show)
    expect(screen.getByText('Here')).toHaveAttribute('href', '/a')
    expect(screen.getByText('Here')).toHaveAttribute('aria-current', 'page')
    await act(async () => {
      void router.navigate({ to: '/c' })
    })
    fireEvent.click(show)
    expect(screen.getByText('Here')).toHaveAttribute('href', '/a#more')
  } finally {
    await act(async () => gate.resolve())
  }
  expect(await screen.findByText('Arrived')).toHaveAttribute('href', '/c')
})

test('appearance changes do not recompute an unchanged custom match', async () => {
  const router = await setup('/posts/1')
  const match = vi.fn(() => true)
  const app = (className: string) => (
    <RouterContextProvider router={router}>
      <Link
        to="/posts"
        active={customActiveLink({ match, activeProps: { className } })}
      >
        Posts
      </Link>
    </RouterContextProvider>
  )
  const view = render(app('first'))
  expect(screen.getByText('Posts')).toHaveClass('first')
  match.mockClear()
  view.rerender(app('second'))
  expect(screen.getByText('Posts')).toHaveClass('second')
  expect(match).not.toHaveBeenCalled()
})

test('an abandoned render does not invalidate the displayed destination', async () => {
  const router = await setup('/posts/1')
  const wait = createControlledPromise<void>()
  const match = vi.fn(() => true)
  const active = customActiveLink({ match })
  function Pending(): never {
    throw wait
  }
  const app = (id: string, label: string) => (
    <RouterContextProvider router={router}>
      <React.Suspense fallback="Loading">
        <Link to="/posts/$id" params={{ id }} active={active}>
          {label}
        </Link>
        {id === '2' && <Pending />}
      </React.Suspense>
    </RouterContextProvider>
  )
  const view = render(app('1', 'First'))
  match.mockClear()
  await act(async () => {
    React.startTransition(() => view.rerender(app('2', 'Second')))
  })
  expect(match).toHaveBeenCalled()
  expect(screen.getByText('First')).toHaveAttribute('href', '/posts/1')
  match.mockClear()
  view.rerender(app('1', 'Updated'))
  expect(screen.getByText('Updated')).toHaveAttribute('href', '/posts/1')
  expect(match).not.toHaveBeenCalled()
})

test('undefined appearance values preserve the host class and style', async () => {
  const router = await setup('/posts')
  const appearance = {
    className: undefined,
    style: undefined,
    title: 'menu item',
  }
  const active = activeLink({
    activeProps: appearance,
    inactiveProps: appearance,
  })
  render(
    <RouterContextProvider router={router}>
      {['/posts', '/posts/1'].map((to) => (
        <Link
          key={to}
          to={to}
          active={active}
          className="base"
          style={{ color: 'red' }}
        >
          {to}
        </Link>
      ))}
    </RouterContextProvider>,
  )
  for (const link of screen.getAllByTitle('menu item')) {
    expect(link).toHaveClass('base')
    expect(link.style.color).toBe('red')
  }
})

test('custom components receive a boolean disabled and an optional href', async () => {
  const router = await setup('/posts')
  const Host = React.forwardRef<
    HTMLAnchorElement,
    React.ComponentPropsWithoutRef<'a'> & { disabled: boolean }
  >(({ disabled, ...props }, ref) => (
    <a ref={ref} {...props} data-disabled={disabled} />
  ))
  const app = (disabled: boolean) => (
    <RouterContextProvider router={router}>
      <Link as={Host} to="/posts" disabled={disabled}>
        Post
      </Link>
    </RouterContextProvider>
  )
  const view = render(app(false))
  const link = screen.getByText('Post')
  expect(link).toHaveAttribute('data-disabled', 'false')
  expect(link).toHaveAttribute('href', '/posts')
  view.rerender(app(true))
  expect(link).toHaveAttribute('data-disabled', 'true')
  expect(link).not.toHaveAttribute('href')
})

test('legacy and future defaults remain independent, including disabled and external links', async () => {
  const router = await setup('/posts')
  const load = vi.spyOn(router, 'preloadRoute')
  router.update({ defaultPreload: 'intent', defaultPreloadDelay: 0 })
  const plan = preloadPlan({ data: focus() })
  render(
    <RouterContextProvider router={router}>
      <Link to="/posts/1">Plain</Link>
      <LegacyLink to="/posts/1">Legacy</LegacyLink>
      <Link to="/posts/1" disabled preload={plan}>
        Disabled
      </Link>
      <Link to="/posts/1" reloadDocument preload={plan}>
        Reload
      </Link>
      <Link to="/" href="https://example.com/" preload={plan}>
        External
      </Link>
    </RouterContextProvider>,
  )
  for (const text of ['Plain', 'Disabled', 'External', 'Reload']) {
    fireEvent.focus(screen.getByText(text))
  }
  expect(load).not.toHaveBeenCalled()
  expect(screen.getByText('Disabled')).not.toHaveAttribute('href')
  expect(screen.getByText('Disabled')).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByText('External')).toHaveAttribute(
    'href',
    'https://example.com/',
  )
  fireEvent.focus(screen.getByText('Legacy'))
  expect(load).toHaveBeenCalledOnce()
})

test('hash-sensitive built-in and custom matches hydrate inactive before checking the browser hash', async () => {
  const server = await setup('/posts', true)
  const client = await setup('/posts#recent')
  const load = vi.spyOn(client, 'preloadRoute')
  const match = vi.fn(() => true)
  const behaviors = [
    activeLink({ exact: true, includeHash: true }),
    customActiveLink({ includeHash: true, match, ariaCurrent: 'location' }),
  ]
  const tree = (router: typeof server) => (
    <RouterContextProvider router={router}>
      <Link to="/posts" hash preload={preloadPlan({ data: mount() })} />
      <Link to="/posts" hash={(prev) => `${prev}-more`} />
      {behaviors.map((active, i) => (
        <Link key={i} to="/posts" hash="recent" active={active}>
          {({ isActive }) => (isActive ? 'selected' : 'other')}
        </Link>
      ))}
    </RouterContextProvider>
  )
  const container = document.createElement('div')
  container.innerHTML = renderToString(tree(server))
  const anchors = container.querySelectorAll('a')
  expect(container.textContent).toBe('otherother')
  expect(match).not.toHaveBeenCalled()
  const onRecoverableError = vi.fn()
  let root!: ReturnType<typeof hydrateRoot>
  await act(() => {
    root = hydrateRoot(container, tree(client), { onRecoverableError })
  })
  expect(onRecoverableError).not.toHaveBeenCalled()
  expect(anchors[0]).toHaveAttribute('href', '/posts#recent')
  expect(load).toHaveBeenCalledOnce()
  expect(anchors[1]).toHaveAttribute('href', '/posts#recent-more')
  expect(anchors[2]).toHaveAttribute('aria-current', 'page')
  expect(anchors[3]).toHaveAttribute('aria-current', 'location')
  expect(container.textContent).toBe('selectedselected')
  await act(() => root.unmount())
})
