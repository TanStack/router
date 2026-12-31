import { expect } from 'vitest'
import { BaseRootRoute, BaseRoute } from '@tanstack/router-core'
import { coreBench } from './bench'
import {
  consumeBenchValue,
  createBenchHistory,
  createCoreBenchRouter,
} from './helpers'
import type {
  AnyRoute,
  AnyRouter,
  RouteMask,
  ToOptions,
} from '@tanstack/router-core'

function createRouter(
  createChildren: (root: AnyRoute) => Array<AnyRoute>,
  initialEntry?: string,
  routeMasks?: Array<RouteMask<any>>,
): AnyRouter {
  const root = new BaseRootRoute({})
  const history = createBenchHistory(initialEntry)
  const router = createCoreBenchRouter({
    routeTree: root.addChildren(createChildren(root)),
    history,
    routeMasks,
  })
  history.destroy()
  return router
}

// One layout per path, each with a parser of its own.
function createNestedParsers(root: AnyRoute) {
  let route = root
  const [first] = ['$org', '$team', '$project', '$task'].map((path) => {
    const parent = route
    route = new BaseRoute({
      getParentRoute: () => parent,
      path,
      params: { parse: (params: Record<string, string>) => params },
    })
    if (parent !== root) {
      parent.addChildren([route])
    }
    return route
  })
  return [first!]
}

const cold: Array<
  [
    name: string,
    createChildren: (root: AnyRoute) => Array<AnyRoute>,
    paths: Array<[path: (id: number) => string, routeId: string]>,
  ]
> = [
  [
    'optional params without a match',
    (root) => [
      new BaseRoute({
        getParentRoute: () => root,
        path: '/{-$a}/{-$b}/{-$c}/{-$d}/{-$e}/{-$f}/end',
      }),
    ],
    [[(id) => `/${id}/x1/x2/x3`, '__root__']],
  ],
  [
    'affixed siblings',
    (root) =>
      [
        '$file',
        '{$file}.json',
        '{$file}.csv',
        'user-{$id}',
        'user-admin-{$id}',
        '@{$handle}',
      ].map(
        (path) =>
          new BaseRoute({ getParentRoute: () => root, path: `/files/${path}` }),
      ),
    [
      [(id) => `/files/user-${id}`, '/files/user-{$id}'],
      [(id) => `/files/user-admin-${id}`, '/files/user-admin-{$id}'],
      [(id) => `/files/${id}.csv`, '/files/{$file}.csv'],
      [(id) => `/files/${id}`, '/files/$file'],
    ],
  ],
  [
    'nested parsers',
    createNestedParsers,
    [[(id) => `/org%20${id}/team/project/task`, '/$org/$team/$project/$task']],
  ],
]

// Like in optional-matching.bench.ts: 2,048 paths exceed twice the capacity of
// the match cache, so every call has to search the route tree.
for (const [name, createChildren, paths] of cold) {
  const router = createRouter(createChildren)
  const batches = Array.from({ length: 128 }, (_, batch) =>
    Array.from({ length: 16 }, (_, offset) =>
      paths[offset % paths.length]![0](batch * 16 + offset),
    ),
  )
  for (const [index, path] of batches[0]!.entries()) {
    expect(router.getMatchedRoutes(path)[0].at(-1)!.id).toBe(
      paths[index % paths.length]![1],
    )
  }
  for (let i = 0; i < 1024; i++) {
    router.getMatchedRoutes(`/prefill-${i}`)
  }

  let cursor = 0
  coreBench(`getMatchedRoutes: cold ${name} (16 paths)`, () => {
    const batch = batches[cursor]!
    cursor = (cursor + 1) % batches.length
    let count = 0
    for (const path of batch) {
      count += router.getMatchedRoutes(path)[0].length
    }
    consumeBenchValue(count)
  })
}

const LINKS = 32
type Dest = ToOptions<AnyRouter, string, string>

const createPhotos = (root: AnyRoute) =>
  ['/photos', '/photos/$photoId', '/photos/$photoId/modal'].map(
    (path) => new BaseRoute({ getParentRoute: () => root, path }),
  )

const currentRouter = createRouter(createPhotos, '/photos/3')
const matchDests: Array<Dest> = Array.from({ length: LINKS }, (_, index) =>
  index % 2
    ? { to: '/photos/$photoId', params: { photoId: String(index) } }
    : { to: '/photos/$photoId' },
)
expect(currentRouter.matchRoute(matchDests[0]!)).toEqual({ photoId: '3' })
expect(currentRouter.matchRoute(matchDests[1]!)).toBe(false)
expect(currentRouter.matchRoute(matchDests[3]!)).toEqual({ photoId: '3' })

coreBench('matchRoute: current location (32 links)', () => {
  let count = 0
  for (const dest of matchDests) {
    if (currentRouter.matchRoute(dest)) {
      count++
    }
  }
  consumeBenchValue(count)
})

const maskedRouter = createRouter(createPhotos, '/photos', [
  {
    routeTree: null as unknown as AnyRoute,
    from: '/photos/$photoId/modal',
    to: '/photos/$photoId',
    params: (prev: { photoId: string }) => ({ photoId: prev.photoId }),
  },
])
const maskedDests: Array<Dest> = Array.from({ length: LINKS }, (_, index) => ({
  to: index % 2 ? '/photos/$photoId/modal' : '/photos/$photoId',
  params: { photoId: String(index) },
}))
expect(maskedRouter.buildLocation(maskedDests[1]!)).toMatchObject({
  pathname: '/photos/1/modal',
  maskedLocation: { pathname: '/photos/1' },
})
expect(
  maskedRouter.buildLocation(maskedDests[0]!).maskedLocation,
).toBeUndefined()

coreBench('buildLocation: route masks (32 links)', () => {
  let length = 0
  for (const dest of maskedDests) {
    // A new options object measures construction, not an identity-cache hit.
    length += maskedRouter.buildLocation({ ...dest }).publicHref.length
  }
  consumeBenchValue(length)
})
