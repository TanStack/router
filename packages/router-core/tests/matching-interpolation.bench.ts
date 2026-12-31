import { describe, expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { matchLocation } from '../src/router'
import { createTestRouter } from './routerTestUtils'
import type { AnyRoute } from '../src'

const cases = [
  {
    name: 'nested required params',
    segments: ['/orgs/$org', '/items/$id'],
    paths: Array.from(
      { length: 32 },
      (_, id) => `/orgs/team%20one/items/item%20${id}`,
    ),
  },
  {
    name: 'non-overlapping params',
    segments: ['/items/$id'],
    paths: Array.from({ length: 256 }, (_, id) => `/items/item%20${id}`),
    misses: true,
  },
  {
    name: 'missing optional params',
    segments: ['/items/{-$lang}/$id'],
    paths: Array.from({ length: 32 }, (_, id) => `/items/item%20${id}`),
  },
  {
    name: 'present optional params',
    segments: ['/items/{-$lang}/$id'],
    paths: Array.from({ length: 32 }, (_, id) => `/items/en/item%20${id}`),
  },
  {
    name: 'affixed splats',
    segments: ['/files/prefix{$}.txt'],
    paths: Array.from(
      { length: 32 },
      (_, id) => `/files/prefixdocs/file%20${id}.txt`,
    ),
  },
]

for (const server of [false, true]) {
  for (const primeLinks of [false, true]) {
    describe(`matching interpolation (server: ${server}, Link-primed: ${primeLinks})`, () => {
      for (const scenario of cases) {
        const root = new BaseRootRoute({})
        let parent: AnyRoute = root
        for (const path of scenario.segments) {
          const parentRoute = parent
          const route = new BaseRoute({
            getParentRoute: () => parentRoute,
            path,
          })
          parent.addChildren([route])
          parent = route
        }
        const history = createMemoryHistory({ initialEntries: ['/'] })
        const router = createTestRouter({
          routeTree: root,
          history,
          isServer: server,
          scrollRestoration: false,
        })
        history.destroy()
        const controller = new AbortController()
        const matchPath = (pathname: string) =>
          matchLocation(
            router,
            { pathname, search: {} },
            controller,
          )[0 /* matches */]

        for (const path of scenario.paths) {
          router.getMatchedRoutes(path)
        }
        if (primeLinks) {
          const paths = scenario.misses
            ? scenario.paths
                .slice(0, 32)
                .map((path) => path.replace('item%20', 'cached%20'))
            : scenario.paths
          for (const path of paths) {
            const [routes, params] = router.getMatchedRoutes(path)
            for (const route of routes) {
              const to: string = route.fullPath
              if (to.includes('$')) {
                router.buildLocation({ to, params })
              }
            }
          }
        }

        let expected = 0
        for (const path of scenario.paths) {
          const matches = matchPath(path)
          expect(matches.at(-1)?.routeId).toBe(parent.id)
          for (const match of matches) {
            expect(match.paramsError).toBeUndefined()
            expected +=
              match.id.length + Object.keys(match._strictParams).length
          }
        }
        let checksum = 0
        test(scenario.name, async ({ bench }) => {
          await bench(
            scenario.name,
            { afterAll: () => expect(checksum).toBe(expected) },
            () => {
              let length = 0
              for (const path of scenario.paths) {
                for (const match of matchPath(path)) {
                  length +=
                    match.id.length + Object.keys(match._strictParams).length
                }
              }
              checksum = length
            },
          ).run({
            time: 1000,
            warmupTime: 300,
            throws: true,
          })
        })
      }
    })
  }
}
