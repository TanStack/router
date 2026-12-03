import { expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute, createControlledPromise } from '../src'
import { createTestRouter } from './routerTestUtils'

const parentData = { token: 'parent-data' }

async function runNavigationScenario(options: {
  repeatNavigation: boolean
  parentError?: Error
}) {
  const parentGate = createControlledPromise<void>()
  const parentStarted = createControlledPromise<void>()
  const childStarted = createControlledPromise<void>()
  const observations: Array<{
    parentLoaderData: unknown
    parentStatus: string
    parentError: unknown
  }> = []
  let parentLoaderCalls = 0
  let childLoaderCalls = 0
  const rootRoute = new BaseRootRoute({})
  const layoutRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    id: 'layout',
    validateSearch: (search: Record<string, unknown>) => ({
      q: typeof search.q === 'string' ? search.q : '',
    }),
    loaderDeps: ({ search }) => ({ q: search.q }),
    loader: async () => {
      parentLoaderCalls++
      parentStarted.resolve()
      await parentGate
      if (options.parentError) {
        throw options.parentError
      }
      return parentData
    },
  })
  const indexRoute = new BaseRoute({
    getParentRoute: () => layoutRoute,
    path: '/',
    loader: async ({ parentMatchPromise }) => {
      childLoaderCalls++
      childStarted.resolve()
      const parent = await parentMatchPromise
      observations.push({
        parentLoaderData: parent.loaderData,
        parentStatus: parent.status,
        parentError: parent.error,
      })
      return {
        parentLoaderData: parent.loaderData,
        parentStatus: parent.status,
      }
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([layoutRoute.addChildren([indexRoute])]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: false,
    origin: 'http://localhost',
    scrollRestoration: false,
  })

  const firstNavigation = router.navigate({
    to: '/',
    search: { q: '1' },
  } as any)
  await parentStarted
  await childStarted

  const secondNavigation = options.repeatNavigation
    ? router.navigate({ to: '/', search: { q: '1' } } as any)
    : undefined
  if (secondNavigation) {
    await Promise.resolve()
  }

  parentGate.resolve()
  await Promise.all(
    secondNavigation ? [firstNavigation, secondNavigation] : [firstNavigation],
  )

  const parentMatch = router.state.matches.find(
    (match) => match.routeId === layoutRoute.id,
  )
  const childMatch = router.state.matches.find(
    (match) => match.routeId === indexRoute.id,
  )

  return {
    parentLoaderCalls,
    childLoaderCalls,
    observedParent: observations[0],
    parentStatus: parentMatch?.status,
    parentLoaderData: parentMatch?.loaderData,
    childLoaderData: childMatch?.loaderData,
  }
}

test('issue #9061: an adopted child loader sees the successor parent data', async () => {
  const result = await runNavigationScenario({ repeatNavigation: true })

  expect(result.parentLoaderCalls).toBe(1)
  expect(result.childLoaderCalls).toBe(1)
  expect(result.observedParent?.parentLoaderData).toEqual(parentData)
  expect(result.parentLoaderData).toEqual(parentData)
  expect(result.childLoaderData).toMatchObject({
    parentLoaderData: parentData,
    parentStatus: 'success',
  })
})

test('an adopted child loader sees the same parent error as a single navigation', async () => {
  const parentError = new Error('parent failed')
  const interleaved = await runNavigationScenario({
    repeatNavigation: true,
    parentError,
  })
  const singleNavigation = await runNavigationScenario({
    repeatNavigation: false,
    parentError,
  })

  expect(singleNavigation.observedParent?.parentStatus).toBe('error')
  expect(singleNavigation.observedParent?.parentError).toBe(parentError)
  expect(interleaved.observedParent?.parentStatus).toBe('error')
  expect(interleaved.observedParent?.parentError).toBe(parentError)
})

test('a single navigation gives the child its parent loader data', async () => {
  const result = await runNavigationScenario({ repeatNavigation: false })

  expect(result.parentLoaderCalls).toBe(1)
  expect(result.childLoaderCalls).toBe(1)
  expect(result.observedParent?.parentLoaderData).toEqual(parentData)
  expect(result.parentLoaderData).toEqual(parentData)
  expect(result.childLoaderData).toMatchObject({
    parentLoaderData: parentData,
    parentStatus: 'success',
  })
})
