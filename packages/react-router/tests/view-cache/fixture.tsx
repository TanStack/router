import * as React from 'react'
import { act, render } from '@testing-library/react'
import { createMemoryHistory } from '@tanstack/history'
import {
  Link,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useLoaderData,
  useLocation,
  useParams,
  useRouter,
  useSearch,
} from '../../src'
import { createViewCacheOutlet } from '../../src/viewCache'
import type { ViewCacheOptions } from '../../src/viewCache'
import type { AnyRouter } from '../../src'

export type Event = [what: string, ...detail: Array<unknown>]

/**
 * Routes: /, /xyz, /foo (layout) with /foo/bar and /foo/asdf, /users/$id
 * (search `q`, loader) with /users/$id/posts. Components log renders and
 * effect runs into `log`.
 */
export function setup(
  opts: {
    cache?: ViewCacheOptions | false
    initial?: string
    strict?: boolean
    configure?: (routes: Record<string, any>) => void
    router?: Record<string, unknown>
  } = {},
) {
  const log: Array<Event> = []
  let instances = 0
  const lenses: Record<string, AnyRouter> = {}
  const loads = { value: 0 }

  const useLife = (name: string, detail?: unknown) => {
    const [inst] = React.useState(() => ++instances)
    log.push(['render', name, inst, detail])
    React.useLayoutEffect(() => {
      log.push(['layout', name, inst, detail])
    })
    React.useEffect(() => {
      log.push(['effect', name, inst, detail])
      return () => {
        log.push(['cleanup', name, inst, detail])
      }
    }, [name, inst, detail])
    return inst
  }

  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Link to="/xyz">link-xyz</Link>
        <Outlet />
      </>
    ),
  })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <div>index</div>,
  })
  const xyzRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/xyz',
    component: function Xyz() {
      useLife('xyz')
      return <div>xyz</div>
    },
  })
  const fooRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/foo',
    component: function Foo() {
      const pathname = useLocation({ select: (l) => l.pathname })
      const inst = useLife('foo', pathname)
      const [count, setCount] = React.useState(0)
      return (
        <div>
          <button onClick={() => setCount((c) => c + 1)}>foo-inc</button>
          <span>{`foo#${inst} count=${count} at=${pathname}`}</span>
          <Outlet />
        </div>
      )
    },
  })
  const barRoute = createRoute({
    getParentRoute: () => fooRoute,
    path: '/bar',
    component: function Bar() {
      const pathname = useLocation({ select: (l) => l.pathname })
      const inst = useLife('bar', pathname)
      lenses.bar = useRouter()
      return <div>{`bar#${inst}`}</div>
    },
  })
  const asdfRoute = createRoute({
    getParentRoute: () => fooRoute,
    path: '/asdf',
    component: function Asdf() {
      const inst = useLife('asdf')
      return <div>{`asdf#${inst}`}</div>
    },
  })
  const usersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/users/$id',
    validateSearch: (search: Record<string, unknown>) => ({
      q: (search.q as string | undefined) ?? '',
    }),
    loaderDeps: ({ search }) => ({ q: search.q }),
    loader: ({ params, deps }) => {
      loads.value++
      return { id: params.id, q: deps.q ?? '' }
    },
    component: function User() {
      const { id } = useParams({ from: '/users/$id' })
      const data = useLoaderData({ from: '/users/$id' })
      const inst = useLife('user', id)
      log.push(['user-data', inst, id, data])
      const [count, setCount] = React.useState(0)
      return (
        <div>
          <button onClick={() => setCount((c) => c + 1)}>{`inc-${id}`}</button>
          <input aria-label={`input-${id}`} />
          <span>{`user#${inst} id=${id} data=${data.id} count=${count}`}</span>
          <Memo />
          <Outlet />
        </div>
      )
    },
  })
  // React bug react/react#38474: context consumers inside React.memo must not
  // stay stale after a reveal.
  const Memo = React.memo(function Memo() {
    const { q } = useSearch({ from: '/users/$id' })
    const data = useLoaderData({ from: '/users/$id' })
    useLife('memo', `${q}|${data.q}`)
    return <span>{`memo q=${q} data=${data.q}`}</span>
  })
  const postsRoute = createRoute({
    getParentRoute: () => usersRoute,
    path: '/posts',
    component: function Posts() {
      const { id } = useParams({ from: '/users/$id/posts' })
      const inst = useLife('posts', id)
      const [count, setCount] = React.useState(0)
      return (
        <div>
          <button onClick={() => setCount((c) => c + 1)}>
            {`posts-inc-${id}`}
          </button>
          <span>{`posts#${inst} id=${id} count=${count}`}</span>
        </div>
      )
    },
  })

  const routes = {
    rootRoute,
    indexRoute,
    xyzRoute,
    fooRoute,
    barRoute,
    asdfRoute,
    usersRoute,
    postsRoute,
  }
  opts.configure?.(routes)

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      indexRoute,
      xyzRoute,
      fooRoute.addChildren([barRoute, asdfRoute]),
      usersRoute.addChildren([postsRoute]),
    ]),
    history: createMemoryHistory({ initialEntries: [opts.initial ?? '/'] }),
    outlet:
      opts.cache === false ? undefined : createViewCacheOutlet(opts.cache),
    ...opts.router,
  })

  const tree = <RouterProvider router={router} />
  render(opts.strict ? <React.StrictMode>{tree}</React.StrictMode> : tree)

  const go = async (
    to: string,
    search?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => {
    await act(() => router.navigate({ to, search, ...options } as any))
  }
  const mark = () => {
    const at = log.length
    return () => log.slice(at)
  }
  return { router, routes, log, lenses, loads, go, mark }
}

/** Keeps `q` out of `/users/$id`'s loader deps: a `q` change keeps its match. */
export const searchOnly = (routes: Record<string, any>) =>
  routes.usersRoute.update({ loaderDeps: () => ({}) })

export const pick = (events: Array<Event>, what: string, name?: string) =>
  events
    .filter((e) => e[0] === what && (name === undefined || e[1] === name))
    .map((e) => e[3])

/** Leaf elements React keeps in the document, visible or hidden. */
export const count = (re: RegExp) =>
  Array.from(document.querySelectorAll('span,div')).filter(
    (e) => e.children.length === 0 && re.test(e.textContent ?? ''),
  ).length

/** Mulberry32: tiny seeded PRNG so fuzz failures are reproducible. */
export function prng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
