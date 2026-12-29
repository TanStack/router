import { describe, expect, test } from 'vitest'
import { createServerHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { findRouteMatch, processRouteTree } from '../src/new-process-route-tree'
import { createTestRouter } from './routerTestUtils'
import type { AnyRoute } from '../src'

type Shape = 'static' | 'dynamic' | 'nested' | 'mixed'

function createTree(count: number, shape: Shape) {
  const root = new BaseRootRoute({})
  const child = (parent: AnyRoute, path: string) =>
    new BaseRoute({ getParentRoute: () => parent, path })
  if (shape === 'nested') {
    return root.addChildren(
      Array.from({ length: count / 10 }, (_, group) => {
        const parent = child(root, `/orgs/group-${group}/$org`)
        return parent.addChildren(
          Array.from({ length: 9 }, (_, index) =>
            child(parent, `/items/section-${index}/$id`),
          ),
        )
      }),
    )
  }
  return root.addChildren(
    Array.from({ length: count }, (_, index) => {
      const path =
        shape === 'static'
          ? `/static-${index}/about`
          : shape === 'dynamic'
            ? `/section-${index}/$id`
            : [
                `/mixed-${index}/$org/items/$id`,
                `/mixed-${index}/{-$lang}/$id`,
                `/mixed-${index}/pre{$id}suffix/{-$lang}`,
                `/mixed-${index}/files/prefix{$}.txt`,
              ][index % 4]!
      return child(root, path)
    }),
  )
}

test('fresh server router with a shared route tree', async ({ bench }) => {
  const routeTree = createTree(100, 'mixed')
  const create = () => {
    const router = createTestRouter({ routeTree, isServer: true })
    router.update({
      history: createServerHistory('/mixed-0/one/items/two'),
      origin: 'https://example.com',
    })
    return router
  }
  expect(create().latestLocation.pathname).toBe('/mixed-0/one/items/two')

  await bench('constructor and request update', {}, () => {
    for (let i = 0; i < 32; i++) {
      create()
    }
  }).run({ time: 1500, warmupTime: 500, throws: true })
})

// Keep first-use interpolation and object allocation out of the processing-only case.
for (const count of [100, 1000, 10000]) {
  describe.each<Shape>(['static', 'dynamic', 'nested', 'mixed'])(
    `route-tree construction (${count} routes, %s)`,
    (shape) => {
      let tree = createTree(count, shape)
      let result = processRouteTree<AnyRoute>(tree)
      const expectedPath =
        shape === 'static'
          ? '/static-0/about'
          : shape === 'dynamic'
            ? '/section-0/one'
            : shape === 'nested'
              ? '/orgs/group-0/one/items/section-0/two'
              : '/mixed-0/one/items/two'
      const verify = () => {
        expect(Object.keys(result.routesById)).toHaveLength(count + 1)
        expect(
          findRouteMatch(expectedPath, result.processedTree),
        ).not.toBeNull()
      }
      verify()

      test('processRouteTree + route.init on fresh objects', async ({
        bench,
      }) => {
        await bench(
          'processRouteTree + route.init on fresh objects',
          {
            beforeEach: () => {
              tree = createTree(count, shape)
            },
            afterAll: verify,
          },
          () => {
            result = processRouteTree<AnyRoute>(tree)
          },
        ).run({
          time: 1500,
          warmupTime: 500,
          throws: true,
        })
      })

      test('route objects + processRouteTree + route.init', async ({
        bench,
      }) => {
        await bench(
          'route objects + processRouteTree + route.init',
          { afterAll: verify },
          () => {
            result = processRouteTree<AnyRoute>(createTree(count, shape))
          },
        ).run({
          time: 1500,
          warmupTime: 500,
          throws: true,
        })
      })
    },
  )
}
