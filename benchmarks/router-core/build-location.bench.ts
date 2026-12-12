import { expect, test } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  composeRewrites,
  retainSearchParams,
} from '@tanstack/router-core'
import {
  benchName,
  consumeBenchValue,
  coreBenchOptions,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'
import type { AnyRouter, ParsedLocation } from '@tanstack/router-core'

const LINKS = 32
const PUBLICATIONS_PER_CALL = 4

type Dest = Record<string, unknown> & { _fromLocation?: ParsedLocation }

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
    ...(options.withMiddleware
      ? { search: { middlewares: [retainSearchParams(['page', 'sort'])] } }
      : {}),
  } as any)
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
      // Pass a fresh options object per build (matching initial Link mount / prop updates)
      // so `RouterCore.staticLocations` WeakMap doesn't turn this into a WeakMap.get microbench.
      totalLength += router.buildLocation({
        ...dest,
        _fromLocation: location,
      } as any).href.length
    }
  }
  return totalLength
}

const plainRouter = createBuildLocationRouter({})
const plainDests: Array<Dest> = Array.from({ length: LINKS }, (_, index) =>
  index % 2 === 0
    ? { to: '/posts/$postId', params: { postId: `item-${index}` } }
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

// Pre-bench sanity assertions.
{
  plainDests[0]!._fromLocation = plainRouter.latestLocation
  expect(plainRouter.buildLocation(plainDests[0] as any).href).toBe(
    '/posts/item-0',
  )
  plainDests[1]!._fromLocation = plainRouter.latestLocation
  expect(plainRouter.buildLocation(plainDests[1] as any).href).toBe(
    '/posts/item-1/edit',
  )

  middlewareDests[1]!._fromLocation = middlewareRouter.latestLocation
  expect(middlewareRouter.buildLocation(middlewareDests[1] as any).href).toBe(
    '/posts/item-1?page=3&sort=desc',
  )

  rewriteDests[0]!._fromLocation = rewriteRouter.latestLocation
  expect(rewriteRouter.buildLocation(rewriteDests[0] as any).href).toBe(
    '/app/en/posts/item-0/edit?page=1&sort=desc',
  )
}

test('buildLocation: static + dynamic params (32 links x 4)', async ({
  bench,
}) => {
  await bench(
    benchName('buildLocation: static + dynamic params (32 links x 4)'),
    () => {
      consumeBenchValue(runPublications(plainRouter, plainDests))
    },
  ).run(coreBenchOptions)
})

test('buildLocation: retainSearchParams middleware (32 links x 4)', async ({
  bench,
}) => {
  await bench(
    benchName('buildLocation: retainSearchParams middleware (32 links x 4)'),
    () => {
      consumeBenchValue(runPublications(middlewareRouter, middlewareDests))
    },
  ).run(coreBenchOptions)
})

test('buildLocation: basepath + composed output rewrite (32 links x 4)', async ({
  bench,
}) => {
  await bench(
    benchName(
      'buildLocation: basepath + composed output rewrite (32 links x 4)',
    ),
    () => {
      consumeBenchValue(runPublications(rewriteRouter, rewriteDests))
    },
  ).run(coreBenchOptions)
})
