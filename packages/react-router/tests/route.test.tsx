import React from 'react'
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

import {
  RouterProvider,
  createBrowserHistory,
  createLazyFileRoute,
  createLazyRoute,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  notFound,
} from '../src'
import type { AnyRoute, RouterHistory } from '../src'

let history: RouterHistory

beforeEach(() => {
  history = createBrowserHistory()
  expect(window.location.pathname).toBe('/')
})

afterEach(() => {
  history.destroy()
  vi.resetAllMocks()
  window.history.replaceState(null, 'root', '/')
  cleanup()
})

const copyRoute = (route: AnyRoute): AnyRoute =>
  Object.create(
    Object.getPrototypeOf(route),
    Object.getOwnPropertyDescriptors(route),
  )

test.each<[string, (route: AnyRoute) => any]>([
  ['createRoute', (route) => route],
  ['getRouteApi', (route) => getRouteApi(route.id)],
  ['createLazyRoute', (route) => createLazyRoute(route.id)({})],
  ['createLazyFileRoute', (route) => createLazyFileRoute(route.id)({})],
  // State libraries create such copies, for example Valtio's `snapshot()`.
  ['a frozen copy', (route) => Object.freeze(copyRoute(route))],
])('%s: every hook reads the match of its route', async (_, getSource) => {
  const read = vi.fn()
  const root = createRootRoute()
  const layout = createRoute({ getParentRoute: () => root, id: '_layout' })
  const post = createRoute({
    getParentRoute: () => layout,
    path: 'posts/$postId',
    validateSearch: () => ({ page: 2 }),
    context: () => ({ user: 'Ada' }),
    loaderDeps: () => ({ sort: 'asc' }),
    loader: () => 'post',
  })
  // The hooks run below the route that they read.
  const comment = createRoute({
    getParentRoute: () => post,
    path: 'comments/$commentId',
    validateSearch: () => ({ page: 3 }),
    context: () => ({ draft: true }),
    loaderDeps: () => ({ sort: 'desc' }),
    loader: () => 'comment',
    component: function Comment() {
      const source = getSource(post)
      const navigate = source.useNavigate()
      read({
        routeId: source.useMatch().routeId,
        context: source.useRouteContext(),
        search: source.useSearch(),
        params: source.useParams(),
        loaderDeps: source.useLoaderDeps(),
        loaderData: source.useLoaderData(),
      })
      return <button onClick={() => navigate({ to: './edit' })}>Edit</button>
    },
  })
  const edit = createRoute({ getParentRoute: () => post, path: 'edit' })
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/posts/1/comments/7'] }),
    routeTree: root.addChildren([
      layout.addChildren([post.addChildren([comment, edit])]),
    ]),
  })
  render(<RouterProvider router={router} />)

  fireEvent.click(await screen.findByText('Edit'))
  await vi.waitFor(() =>
    expect(router.state.location.pathname).toBe('/posts/1/edit'),
  )
  expect(read).toHaveBeenCalledWith({
    routeId: '/_layout/posts/$postId',
    context: { user: 'Ada' },
    search: { page: 2 },
    params: { postId: '1' },
    loaderDeps: { sort: 'asc' },
    loaderData: 'post',
  })
})

// A unit test often renders a part of the app below routes of its own.
test('useNavigate of a route starts at its path under a router without that route', async () => {
  const appRoot = createRootRoute()
  const auth = createRoute({ getParentRoute: () => appRoot, id: '_auth' })
  const posts = createRoute({ getParentRoute: () => auth, path: 'posts' })
  createRouter({
    routeTree: appRoot.addChildren([auth.addChildren([posts])]),
    history: createMemoryHistory(),
  })
  function Actions() {
    const navigate = posts.useNavigate()
    return <button onClick={() => navigate({ to: './new' })}>New</button>
  }

  const root = createRootRoute()
  const post = createRoute({
    getParentRoute: () => root,
    path: 'posts/$postId',
    component: Actions,
  })
  const router = createRouter({
    routeTree: root.addChildren([post]),
    history: createMemoryHistory({ initialEntries: ['/posts/7'] }),
  })
  render(<RouterProvider router={router} />)

  fireEvent.click(await screen.findByText('New'))
  await vi.waitFor(() =>
    expect(router.state.location.pathname).toBe('/posts/new'),
  )
})

test('a hook that is not called on its route fails, as it would read the nearest match', () => {
  const route = createRoute({} as any)
  // A component that takes a hook calls it on its props.
  const props: { useLoaderData: () => unknown } = {
    useLoaderData: route.useLoaderData,
  }

  expect(() => props.useLoaderData()).toThrow('as in `Route.useLoaderData()`')
})

test('a hook can be mocked on one route', () => {
  const route = createRoute({} as any)
  const otherRoute = createRoute({} as any)
  const spy = vi.spyOn(route, 'useSearch').mockReturnValue({ page: 1 })
  expect(route.useSearch()).toEqual({ page: 1 })
  expect(vi.isMockFunction(otherRoute.useSearch)).toBe(false)

  spy.mockRestore()
  expect(vi.isMockFunction(route.useSearch)).toBe(false)
})

test('notFound of a route API names its route', () => {
  expect(getRouteApi('/posts').notFound()).toEqual({
    isNotFound: true,
    routeId: '/posts',
  })
})

test('the links of a route start at its path, also when taken off it before its tree exists', async () => {
  const root = createRootRoute()
  const layout = createRoute({ getParentRoute: () => root, id: '_layout' })
  const posts = createRoute({ getParentRoute: () => layout, path: 'posts' })
  const details = createRoute({
    getParentRoute: () => posts,
    path: 'details',
    component: Details,
  })
  const { Link } = posts
  const { Link: ApiLink } = getRouteApi('/_layout/posts')
  const ref = React.createRef<HTMLAnchorElement>()
  function Details() {
    return (
      <>
        <Link to="./new" ref={ref}>
          Route
        </Link>
        <ApiLink to="./new">Route API</ApiLink>
      </>
    )
  }
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/posts/details'] }),
    routeTree: root.addChildren([
      layout.addChildren([posts.addChildren([details])]),
    ]),
  })
  render(<RouterProvider router={router} />)

  expect(await screen.findByText('Route')).toBe(ref.current)
  expect(ref.current).toHaveAttribute('href', '/posts/new')
  expect(screen.getByText('Route API')).toHaveAttribute('href', '/posts/new')
  // React replaces the element of a link that is another component.
  expect(Object.freeze(copyRoute(posts)).Link).toBe(posts.Link)
})

describe('onEnter event', () => {
  it('should have router context defined in router.load()', async () => {
    const fn = vi.fn()
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        return <h1>Index</h1>
      },
      onEnter: ({ context }) => {
        fn(context)
      },
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, context: { foo: 'bar' }, history })

    await router.load()

    expect(fn).toHaveBeenCalledWith({ foo: 'bar' })
  })

  it('should have router context defined in <RouterProvider router={router} />', async () => {
    const fn = vi.fn()
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => {
        return <h1>Index</h1>
      },
      onEnter: ({ context }) => {
        fn(context)
      },
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, context: { foo: 'bar' }, history })

    render(<RouterProvider router={router} />)

    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    expect(fn).toHaveBeenCalledWith({ foo: 'bar' })
  })
})

describe('route.head', () => {
  test('meta', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        meta: [
          { title: 'Root' },
          {
            charSet: 'utf-8',
          },
        ],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        meta: [{ title: 'Index' }],
      }),
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const metaState = router.state.matches.map((m) => m.meta)
    expect(metaState).toEqual([
      [
        { title: 'Root' },
        {
          charSet: 'utf-8',
        },
      ],
      [{ title: 'Index' }],
    ])
  })

  test('meta w/ loader', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        meta: [
          { title: 'Root' },
          {
            charSet: 'utf-8',
          },
        ],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        meta: [{ title: 'Index' }],
      }),
      loader: async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      },
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const metaState = router.state.matches.map((m) => m.meta)
    expect(metaState).toEqual([
      [
        { title: 'Root' },
        {
          charSet: 'utf-8',
        },
      ],
      [{ title: 'Index' }],
    ])
  })

  test('meta is set when loader throws notFound', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        meta: [
          { title: 'Root' },
          {
            charSet: 'utf-8',
          },
        ],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        meta: [{ title: 'Index' }],
      }),
      loader: async () => {
        throw notFound()
      },
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree })
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Not Found')).toBeInTheDocument()

    const metaState = router.state.matches.map((m) => m.meta)
    expect(metaState).toEqual([
      [
        { title: 'Root' },
        {
          charSet: 'utf-8',
        },
      ],
      [{ title: 'Index' }],
    ])
  })

  test('meta is set when loader throws an error', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        meta: [
          { title: 'Root' },
          {
            charSet: 'utf-8',
          },
        ],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        meta: [{ title: 'Index' }],
      }),
      loader: async () => {
        throw new Error('Fly, you fools!')
      },
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree })
    render(<RouterProvider router={router} />)

    expect(await screen.findByText('Fly, you fools!')).toBeInTheDocument()

    const metaState = router.state.matches.map((m) => m.meta)
    expect(metaState).toEqual([
      [
        { title: 'Root' },
        {
          charSet: 'utf-8',
        },
      ],
      [{ title: 'Index' }],
    ])
  })

  test('scripts', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        scripts: [{ src: 'root.js' }, { src: 'root2.js' }],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        scripts: [{ src: 'index.js' }],
      }),
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const scriptsState = router.state.matches.map((m) => m.headScripts)
    expect(scriptsState).toEqual([
      [{ src: 'root.js' }, { src: 'root2.js' }],
      [{ src: 'index.js' }],
    ])
  })

  test('scripts w/ loader', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        scripts: [{ src: 'root.js' }, { src: 'root2.js' }],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        scripts: [{ src: 'index.js' }],
      }),
      loader: async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      },
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const scriptsState = router.state.matches.map((m) => m.headScripts)
    expect(scriptsState).toEqual([
      [{ src: 'root.js' }, { src: 'root2.js' }],
      [{ src: 'index.js' }],
    ])
  })

  test('links', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        links: [{ href: 'root.css' }, { href: 'root2.css' }],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        links: [{ href: 'index.css' }],
      }),
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const linksState = router.state.matches.map((m) => m.links)
    expect(linksState).toEqual([
      [{ href: 'root.css' }, { href: 'root2.css' }],
      [{ href: 'index.css' }],
    ])
  })

  test('links w/loader', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        links: [{ href: 'root.css' }, { href: 'root2.css' }],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        links: [{ href: 'index.css' }],
      }),
      loader: async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      },
      component: () => <div>Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const linksState = router.state.matches.map((m) => m.links)
    expect(linksState).toEqual([
      [{ href: 'root.css' }, { href: 'root2.css' }],
      [{ href: 'index.css' }],
    ])
  })

  test('styles', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        styles: [
          {
            media: 'all and (min-width: 200px)',
            children: '.inline-div { color: blue; }',
          },
        ],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        styles: [
          {
            media: 'all and (min-width: 100px)',
            children: '.inline-div { background-color: yellow; }',
          },
        ],
      }),
      component: () => <div className="inline-div">Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const stylesState = router.state.matches.map((m) => m.styles)
    expect(stylesState).toEqual([
      [
        {
          media: 'all and (min-width: 200px)',
          children: '.inline-div { color: blue; }',
        },
      ],
      [
        {
          media: 'all and (min-width: 100px)',
          children: '.inline-div { background-color: yellow; }',
        },
      ],
    ])
  })

  test('styles w/loader', async () => {
    const rootRoute = createRootRoute({
      head: () => ({
        styles: [
          {
            media: 'all and (min-width: 200px)',
            children: '.inline-div { color: blue; }',
          },
        ],
      }),
    })
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      head: () => ({
        styles: [
          {
            media: 'all and (min-width: 100px)',
            children: '.inline-div { background-color: yellow; }',
          },
        ],
      }),
      loader: async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      },
      component: () => <div className="inline-div">Index</div>,
    })
    const routeTree = rootRoute.addChildren([indexRoute])
    const router = createRouter({ routeTree, history })
    render(<RouterProvider router={router} />)
    const indexElem = await screen.findByText('Index')
    expect(indexElem).toBeInTheDocument()

    const stylesState = router.state.matches.map((m) => m.styles)
    expect(stylesState).toEqual([
      [
        {
          media: 'all and (min-width: 200px)',
          children: '.inline-div { color: blue; }',
        },
      ],
      [
        {
          media: 'all and (min-width: 100px)',
          children: '.inline-div { background-color: yellow; }',
        },
      ],
    ])
  })
})
