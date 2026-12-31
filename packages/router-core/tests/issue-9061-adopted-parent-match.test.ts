import { expect, test, vi } from 'vitest'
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

test('does not keep an adopted child waiting on an aborted parent flight', async () => {
  const abandonedParentGate = createControlledPromise<void>()
  const firstParentStarted = createControlledPromise<void>()
  const latestParentStarted = createControlledPromise<void>()
  const childStarted = createControlledPromise<void>()
  const secondBeforeLoad = createControlledPromise<void>()
  const parentSignals: Array<AbortSignal> = []
  let parentCalls = 0
  let childCalls = 0
  let childBeforeLoadCalls = 0
  let childSignal: AbortSignal | undefined
  let latestNavigationSettled = false

  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/p',
    validateSearch: (search: Record<string, unknown>) => ({
      q: typeof search.q === 'string' ? search.q : '',
    }),
    loaderDeps: ({ search }) => ({ q: search.q }),
    loader: async ({ deps, abortController }) => {
      parentCalls++
      parentSignals.push(abortController.signal)
      if (deps.q === '1') {
        firstParentStarted.resolve()
        await abandonedParentGate
        return { q: '1' }
      }
      latestParentStarted.resolve()
      return { q: '2' }
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/c',
    beforeLoad: () => {
      childBeforeLoadCalls++
      if (childBeforeLoadCalls === 2) {
        secondBeforeLoad.resolve()
      }
    },
    loader: async ({ abortController, parentMatchPromise }) => {
      childCalls++
      childSignal = abortController.signal
      childStarted.resolve()
      const parent = await parentMatchPromise
      return {
        parentLoaderData: parent.loaderData,
        parentStatus: parent.status,
      }
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    isServer: false,
    origin: 'http://localhost',
    scrollRestoration: false,
  })

  const firstNavigation = router.navigate({
    to: '/p/c',
    search: { q: '1' },
  })
  await Promise.all([firstParentStarted, childStarted])

  const secondNavigation = router.navigate({
    to: '/p/c',
    search: { q: '1' },
  })
  await secondBeforeLoad
  for (let i = 0; i < 4; i++) {
    await Promise.resolve()
  }
  expect(parentCalls).toBe(1)
  expect(childCalls).toBe(1)
  expect(parentSignals[0]?.aborted).toBe(false)

  const latestNavigation = router
    .navigate({
      to: '/p/c',
      search: { q: '2' },
    })
    .then(() => {
      latestNavigationSettled = true
    })

  try {
    await latestParentStarted
    await vi.waitFor(() => expect(parentSignals[0]?.aborted).toBe(true))
    await vi.waitFor(() =>
      expect({
        parentCalls,
        childCalls,
        abandonedParentAborted: parentSignals[0]?.aborted,
        childFlightAborted: childSignal?.aborted,
        latestNavigationSettled,
      }).toEqual({
        parentCalls: 2,
        childCalls: 1,
        abandonedParentAborted: true,
        childFlightAborted: false,
        latestNavigationSettled: true,
      }),
    )
  } finally {
    abandonedParentGate.resolve()
    await Promise.allSettled([
      firstNavigation,
      secondNavigation,
      latestNavigation,
    ])
  }
})
