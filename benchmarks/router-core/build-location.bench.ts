import { expect } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  composeRewrites,
  retainSearchParams,
} from '@tanstack/router-core'
import { coreBench } from './bench'
import {
  consumeBenchValue,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'
import type { AnyRouter, ToOptions } from '@tanstack/router-core'

const LINKS = 32
const PUBLICATIONS_PER_CALL = 4

type Dest = ToOptions<AnyRouter, string, string>

function createBuildLocationRouter(options: {
  withMiddleware?: boolean
  withRewrite?: boolean
}) {
  const root = new BaseRootRoute({
    validateSearch: (search: Record<string, unknown>) => ({
      page: Number(search.page ?? 1),
      sort: typeof search.sort === 'string' ? search.sort : 'asc',
    }),
  })
  const posts = new BaseRoute({
    getParentRoute: () => root,
    path: '/posts',
    search: options.withMiddleware
      ? { middlewares: [retainSearchParams(['page', 'sort'])] }
      : undefined,
  })
  const post = new BaseRoute({
    getParentRoute: () => posts,
    path: '/$postId',
  })
  const edit = new BaseRoute({
    getParentRoute: () => post,
    path: '/edit',
  })

  const initialEntry = options.withRewrite
    ? '/app/en/posts/1?page=2&sort=desc'
    : '/posts/1?page=2&sort=desc'
  const history = createBenchHistory(initialEntry)
  const router = createCoreBenchRouter({
    routeTree: root.addChildren([
      posts.addChildren([post.addChildren([edit])]),
    ]),
    history,
    ...(options.withRewrite
      ? {
          basepath: '/app',
          rewrite: composeRewrites([
            {
              input: ({ url }) => {
                if (url.pathname.startsWith('/en/')) {
                  url.pathname = url.pathname.slice(3)
                }
                return url
              },
              output: ({ url }) => {
                if (!url.pathname.startsWith('/en/')) {
                  url.pathname = `/en${url.pathname}`
                }
                return url
              },
            },
          ]),
        }
      : {}),
  })
  history.destroy()
  return router
}

function runPublications(router: AnyRouter, dests: Array<Dest>) {
  let totalLength = 0
  for (let pub = 0; pub < PUBLICATIONS_PER_CALL; pub++) {
    const location = { ...router.latestLocation }
    for (const dest of dests) {
      // A new options object measures construction, not an identity-cache hit.
      totalLength += router.buildLocation({
        ...dest,
        _fromLocation: location,
      }).publicHref.length
    }
  }
  return totalLength
}

const plainRouter = createBuildLocationRouter({})
const plainDests: Array<Dest> = Array.from({ length: LINKS }, (_, index) =>
  index % 2 === 0
    ? { to: '/posts' }
    : { to: '/posts/$postId/edit', params: { postId: `item-${index}` } },
)

const middlewareRouter = createBuildLocationRouter({ withMiddleware: true })
const middlewareDests: Array<Dest> = Array.from(
  { length: LINKS },
  (_, index) => ({
    to: '/posts/$postId',
    params: { postId: `item-${index}` },
    search: (prev: { page?: number; sort?: string }) => ({
      page: (prev.page ?? 1) + (index % 3),
    }),
  }),
)

const rewriteRouter = createBuildLocationRouter({ withRewrite: true })
const rewriteDests: Array<Dest> = Array.from({ length: LINKS }, (_, index) => ({
  to: '/posts/$postId/edit',
  params: { postId: `item-${index}` },
  search: { page: index + 1, sort: 'desc' },
}))

expect(plainRouter.buildLocation(plainDests[0]!).publicHref).toBe('/posts')
expect(plainRouter.buildLocation(plainDests[1]!).publicHref).toBe(
  '/posts/item-1/edit',
)
expect(middlewareRouter.buildLocation(middlewareDests[1]!).publicHref).toBe(
  '/posts/item-1?page=3&sort=desc',
)
expect(rewriteRouter.buildLocation(rewriteDests[0]!).publicHref).toBe(
  '/app/en/posts/item-0/edit?page=1&sort=desc',
)

coreBench('buildLocation: static + dynamic params (32 links x 4)', () => {
  consumeBenchValue(runPublications(plainRouter, plainDests))
})

for (const [name, value] of [
  ['separated', 'item /?#% caf\u00e9'],
  ['adjacent', '\u65e5\u672c\u8a9e \u{1F680}'],
] as const) {
  const dests: Array<Dest> = Array.from({ length: LINKS }, (_, index) => ({
    to: '/posts/$postId',
    params: { postId: `${value}-${index}` },
  }))
  expect(plainRouter.buildLocation(dests[0]!).publicHref).toBe(
    `/posts/${encodeURIComponent(value)}-0`,
  )
  coreBench(`buildLocation: ${name} Unicode and spaces (32 links x 4)`, () => {
    consumeBenchValue(runPublications(plainRouter, dests))
  })
}

coreBench('buildLocation: retainSearchParams middleware (32 links x 4)', () => {
  consumeBenchValue(runPublications(middlewareRouter, middlewareDests))
})

coreBench(
  'buildLocation: basepath + composed output rewrite (32 links x 4)',
  () => {
    consumeBenchValue(runPublications(rewriteRouter, rewriteDests))
  },
)
