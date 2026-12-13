import {
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { expect, test, vi } from 'vitest'
import { createScenarioSetup } from './scenarios/harness'
import { makeLoaderData } from './scenarios/loaders/shared'
import { leafParamSets, smallHash } from './scenarios/nested-params/shared'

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

test.each(['blocked', 'once', 'twice'])(
  'hover waits for a single preload (mouseover handled %s)',
  async (delivery) => {
    const loader = vi.fn(async () => 'items loaded')
    const scenario = createScenarioSetup({
      frameworkLabel: 'React',
      mount(container, history) {
        const root = createRootRoute()
        const items = createRoute({
          getParentRoute: () => root,
          path: '/items',
          loader,
        })
        const router = createRouter({
          history,
          routeTree: root.addChildren([items]),
          defaultPreloadStaleTime: 0,
        })
        const link = document.createElement('a')
        link.dataset.testid = 'items'
        container.append(link)
        if (delivery === 'blocked') {
          container.addEventListener(
            'mouseover',
            (e) => e.stopPropagation(),
            true,
          )
        }
        link.addEventListener('mouseover', () => {
          void router.preloadRoute({ to: '/items' })
          if (delivery === 'twice') {
            void router.preloadRoute({ to: '/items' })
          }
        })
        return { router, unmount() {} }
      },
      steps: [{ type: 'hover', testId: 'items' }],
      assertAfterStep: (_index, _container, _history, preloaded) => {
        expect(preloaded?.at(-1)?.loaderData).toBe('items loaded')
      },
    })

    try {
      if (delivery === 'once') {
        await scenario.before()
        await scenario.tick()
        expect(loader).toHaveBeenCalledTimes(2)
      } else {
        await expect(scenario.before()).rejects.toThrow(/items.*preload/)
      }
    } finally {
      scenario.after()
    }
  },
)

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
