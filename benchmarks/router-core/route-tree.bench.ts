import { expect, test } from 'vitest'
import {
  benchName,
  consumeBenchValue,
  coreBenchOptions,
  createBenchHistory,
  createCoreBenchRouter,
  createMixedRouteTree,
  createNestedRouteTree,
} from './helpers'

const CONSTRUCTIONS_PER_CALL = 8

function verifyMixedTree() {
  const history = createBenchHistory('/orgs/acme/items-1/42')
  const router = createCoreBenchRouter({
    routeTree: createMixedRouteTree(100),
    history,
  })
  const routeCount = Object.keys(router.routesById).length
  const matches = router.matchRoutes('/orgs/acme/items-1/42', {})
  history.destroy()

  expect(routeCount).toBe(101)
  expect(matches.length).toBe(2)
  expect(matches[1]?.params).toEqual({ orgId: 'acme', itemId: '42' })
}

function verifyNestedTree() {
  const history = createBenchHistory('/orgs/group-0/acme/items/section-0/42')
  const router = createCoreBenchRouter({
    routeTree: createNestedRouteTree(10, 9),
    history,
  })
  const routeCount = Object.keys(router.routesById).length
  const matches = router.matchRoutes(
    '/orgs/group-0/acme/items/section-0/42',
    {},
  )
  history.destroy()

  expect(routeCount).toBe(101)
  expect(matches.length).toBe(3)
  expect(matches[2]?.params).toEqual({ orgId: 'acme', itemId: '42' })
}

verifyMixedTree()
verifyNestedTree()

test('route-tree: construct 100-route mixed tree + RouterCore', async ({
  bench,
}) => {
  await bench(
    benchName('route-tree: construct 100-route mixed tree + RouterCore'),
    () => {
      let totalRoutes = 0
      for (let i = 0; i < CONSTRUCTIONS_PER_CALL; i++) {
        const history = createBenchHistory('/static-0/overview')
        const router = createCoreBenchRouter({
          routeTree: createMixedRouteTree(100),
          history,
        })
        totalRoutes += Object.keys(router.routesById).length
        history.destroy()
      }
      consumeBenchValue(totalRoutes)
    },
  ).run(coreBenchOptions)
})

test('route-tree: construct 100-route nested tree + RouterCore', async ({
  bench,
}) => {
  await bench(
    benchName('route-tree: construct 100-route nested tree + RouterCore'),
    () => {
      let totalRoutes = 0
      for (let i = 0; i < CONSTRUCTIONS_PER_CALL; i++) {
        const history = createBenchHistory(
          '/orgs/group-0/acme/items/section-0/42',
        )
        const router = createCoreBenchRouter({
          routeTree: createNestedRouteTree(10, 9),
          history,
        })
        totalRoutes += Object.keys(router.routesById).length
        history.destroy()
      }
      consumeBenchValue(totalRoutes)
    },
  ).run(coreBenchOptions)
})
