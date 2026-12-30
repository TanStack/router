import {
  Link,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import { expect, onTestFinished, test, vi } from 'vitest'
import { createScenarioSetup } from './scenarios/harness'
import { makeLoaderData } from './scenarios/loaders/shared'
import { leafParamSets, smallHash } from './scenarios/nested-params/shared'
import type { AnyRouter } from '@tanstack/react-router'
import type { ScenarioStep } from './scenarios/harness'

test('loader revisits produce fresh data and changing destinations update both selectors', () => {
  for (const kind of ['fresh', 'cached', 'deps'] as const) {
    const first = makeLoaderData(kind, 1)
    const next = makeLoaderData(kind, 2)
    const revisit = makeLoaderData(kind, 1)

    expect(first.items).toHaveLength(50)
    expect(next.items[0]!.value).not.toBe(first.items[0]!.value)
    expect(next.checksum).not.toBe(first.checksum)
    expect(revisit).toEqual(first)
    expect(revisit.items[0]).not.toBe(first.items[0])
  }
})

test('both nested params selectors distinguish changes at each depth', () => {
  for (const key of ['a', 'd', 'h'] as const) {
    const values = new Set(leafParamSets.map((params) => params[key]))
    for (const suffix of ['', ':2']) {
      const selected = [...values].map((value) => smallHash(value + suffix))
      expect(new Set(selected).size).toBe(values.size)
    }
  }
})

test('each invocation releases its scroll listeners and navigation steps', async () => {
  const add = globalThis.addEventListener
  const addDocument = document.addEventListener
  const originalTimeout = window.setTimeout
  const scenario = createScenarioSetup({
    frameworkLabel: 'React',
    mount: (_, history) => ({
      router: createRouter({
        history,
        routeTree: createRootRoute(),
        scrollRestoration: true,
      }),
      unmount() {},
    }),
    steps: [{ type: 'run', run() {} }],
  })

  for (let i = 0; i < 2; i++) {
    await scenario.before()
    try {
      expect(globalThis.addEventListener).toBe(add)
      expect(document.addEventListener).toBe(addDocument)
      dispatchEvent(new PageTransitionEvent('pagehide'))
      expect(history.scrollRestoration).toBe('auto')
      dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      expect(history.scrollRestoration).toBe('manual')
    } finally {
      scenario.after()
    }

    dispatchEvent(new PageTransitionEvent('pagehide'))
    expect(history.scrollRestoration).toBe('manual')
    history.scrollRestoration = 'auto'
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
    expect(history.scrollRestoration).toBe('auto')
    expect(window.setTimeout).toBe(originalTimeout)
    await expect(scenario.tick()).rejects.toThrow('Benchmark not initialized')
  }
})

test('failed mounts restore the environment without relying on after hooks', async () => {
  const add = globalThis.addEventListener
  const addDocument = document.addEventListener
  const originalTimeout = window.setTimeout
  const onScroll = vi.fn()
  const scenario = createScenarioSetup({
    frameworkLabel: 'React',
    mount() {
      document.addEventListener('scroll', onScroll, true)
      throw new Error('Mount failed')
    },
    steps: [],
  })

  await expect(scenario.before()).rejects.toThrow('Mount failed')
  expect(globalThis.addEventListener).toBe(add)
  expect(document.addEventListener).toBe(addDocument)
  expect(window.setTimeout).toBe(originalTimeout)
  expect(document.body.childElementCount).toBe(0)
  document.dispatchEvent(new Event('scroll'))
  expect(onScroll).not.toHaveBeenCalled()
})

/** An app with a cached page, which an `invalidate` step marks as stale. */
function createCachedPageScenario(visit: ScenarioStep) {
  // The harness drives React without act(), as the benchmarks do.
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const loader = vi.fn(() => loader.mock.calls.length)
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Link to="/cached" data-testid="go-cached" />
        <Link to="/other" data-testid="go-other" />
        <Outlet />
      </>
    ),
  })
  const cachedRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/cached',
    loader,
    staleTime: 1e9,
    gcTime: 1e9,
    component: () => <p data-testid="runs">{cachedRoute.useLoaderData()}</p>,
  })
  const otherRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
  })
  const scenario = createScenarioSetup({
    frameworkLabel: 'React',
    mount(container, history) {
      const router = createRouter({
        history,
        routeTree: rootRoute.addChildren([cachedRoute, otherRoute]),
      })
      const root = createRoot(container)
      root.render(<RouterProvider router={router} />)
      return { router, unmount: () => root.unmount() }
    },
    steps: [
      visit,
      'go-other',
      // Marks the cached match invalid, so the next visit shows it at once and
      // reloads it in the background.
      { type: 'invalidate' },
    ],
  })
  onTestFinished(() => scenario.after())
  return { scenario, loader }
}

test('a click with settle hops ends after the background reload it starts', async () => {
  const { scenario, loader } = createCachedPageScenario({
    type: 'click',
    testId: 'go-cached',
    settleHops: 2,
  })

  await scenario.before()
  loader.mockClear()
  await scenario.tick()

  expect(loader).toHaveBeenCalledOnce()
  expect(document.querySelector('[data-testid="runs"]')?.textContent).toBe('1')
})

test('the setup fails if a step leaves a background reload running', async () => {
  const { scenario } = createCachedPageScenario('go-cached')

  await expect(scenario.before()).rejects.toThrow(
    'Step 0 ended before all of its work was done',
  )
  expect(document.body.childElementCount).toBe(0)
})

test('a benchmark fails if its measured steps do other work than in the setup', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  let router!: AnyRouter
  let isMeasured = false
  const scenario = createScenarioSetup({
    frameworkLabel: 'React',
    mount(container, history) {
      const rootRoute = createRootRoute({
        component: () => <p data-testid="ready" />,
      })
      router = createRouter({ history, routeTree: rootRoute })
      const root = createRoot(container)
      root.render(<RouterProvider router={router} />)
      return { router, unmount: () => root.unmount() }
    },
    steps: [
      {
        type: 'run',
        run: () => (isMeasured ? router.invalidate() : undefined),
      },
    ],
    readyTestId: 'ready',
  })
  onTestFinished(() => scenario.after())

  await scenario.before()
  isMeasured = true
  await scenario.tick()
  await scenario.finishBatch()

  expect(() => scenario.after()).toThrow(
    'Expected 0 renders in 1 steps, received 1',
  )
  expect(document.body.childElementCount).toBe(0)
})

test('the checks of a scenario only run in the setup', async () => {
  const assertAfterStep = vi.fn()
  const scenario = createScenarioSetup({
    frameworkLabel: 'React',
    mount: (_, history) => ({
      router: createRouter({ history, routeTree: createRootRoute() }),
      unmount() {},
    }),
    steps: [{ type: 'run', run() {} }],
    assertAfterStep,
  })
  onTestFinished(() => scenario.after())

  await scenario.before()
  // One step in the warm-up lap and in the checked lap
  expect(assertAfterStep).toHaveBeenCalledTimes(2)
  assertAfterStep.mockClear()
  await scenario.tick()
  await scenario.finishBatch()
  scenario.after()

  // They may count calls, or need objects that only exist in the setup.
  expect(assertAfterStep).not.toHaveBeenCalled()
})

test('a profile can stop in the middle of a batch', async () => {
  const { scenario } = createCachedPageScenario({
    type: 'click',
    testId: 'go-cached',
    settleHops: 2,
  })

  await scenario.before()
  void scenario.tick()

  expect(() => scenario.after()).not.toThrow()
  expect(document.body.childElementCount).toBe(0)
})
