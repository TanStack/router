import type { NavigateOptions } from '@tanstack/router-core'
import {
  captureScrollRestorationListeners,
  finishBatch,
} from './scenarios/harness.ts'
import { getRequiredLink, waitForRequiredLink } from './setup-helpers.ts'

interface BaselineRouter {
  load: () => Promise<void>
  subscribe: (eventType: 'onRendered', callback: () => void) => () => void
  navigate: (options: NavigateOptions) => Promise<void>
  history: {
    destroy: () => void
  }
  state: {
    location: {
      pathname: string
      search: Record<string, unknown>
    }
  }
}

export interface BaselineSetupOptions {
  frameworkLabel: string
  mountTestApp: (container: Element) => {
    router: BaselineRouter
    unmount: () => void
  }
}

const expectedSteps: ReadonlyArray<{ pathname: string; page?: number }> = [
  { pathname: '/items/1' },
  { pathname: '/items/1/details' },
  { pathname: '/items/2/details' },
  { pathname: '/items/2' },
  { pathname: '/search', page: 1 },
  { pathname: '/search', page: 2 },
  { pathname: '/search', page: 1 },
  { pathname: '/ctx/1' },
  { pathname: '/ctx/2' },
  { pathname: '/items/2' },
]

export function createBaselineSetup(options: BaselineSetupOptions) {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `client-nav benchmark is running without NODE_ENV=production; ${options.frameworkLabel} dev overhead will dominate results.`,
    )
  }

  let container: HTMLDivElement | undefined = undefined
  let unmount: (() => void) | undefined = undefined
  let unsub = () => {}
  let cleanupScrollRestorationListeners = () => {}
  let destroyHistory = () => {}
  let stepIndex = 0
  let next: () => Promise<void> = () =>
    Promise.reject(new Error('Test not initialized'))

  async function before() {
    stepIndex = 0
    container = document.createElement('div')
    document.body.append(container)

    const capturedListeners = captureScrollRestorationListeners()
    let mounted: { router: BaselineRouter; unmount: () => void }
    try {
      mounted = options.mountTestApp(container)
    } finally {
      capturedListeners.stop()
      cleanupScrollRestorationListeners = capturedListeners.cleanup
    }

    const { router, unmount: dispose } = mounted
    unmount = dispose
    destroyHistory = () => {
      router.history.destroy()
    }

    let resolveRendered: () => void = () => {}
    unsub = router.subscribe('onRendered', () => {
      resolveRendered()
    })

    const navigate = (opts: NavigateOptions) =>
      new Promise<void>((resolveNext) => {
        resolveRendered = resolveNext
        void router.navigate(opts)
      })

    const click = (testId: string, cache?: Map<string, HTMLAnchorElement>) =>
      new Promise<void>((resolveNext) => {
        resolveRendered = resolveNext

        getRequiredLink(container!, testId, cache).dispatchEvent(
          new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            button: 0,
          }),
        )
      })

    await router.load()

    const cachedLinks = new Map<string, HTMLAnchorElement>()
    for (const testId of ['go-items-1', 'go-items-2', 'go-search', 'go-ctx']) {
      await waitForRequiredLink(container, testId, cachedLinks)
    }

    const steps = [
      () => click('go-items-1', cachedLinks),
      () => click('items-details'),
      () =>
        navigate({
          to: '/items/$id/details',
          params: { id: 2 },
          replace: true,
        }),
      () => click('items-parent'),
      () => click('go-search', cachedLinks),
      () => click('search-next-page'),
      () =>
        navigate({
          to: '/search',
          search: { page: 1, filter: 'all' },
          replace: true,
        }),
      () => click('go-ctx', cachedLinks),
      () =>
        navigate({
          to: '/ctx/$id',
          params: { id: 2 },
          replace: true,
        }),
      () => click('go-items-2', cachedLinks),
    ] as const

    // One deterministic warm-up lap so caches (e.g. matchCache) are populated
    // before measurement and each step's navigation target is sanity-checked.
    for (const [index, runStep] of steps.entries()) {
      await runStep()
      const expected = expectedSteps[index]!
      const { pathname, search } = router.state.location
      if (pathname !== expected.pathname) {
        throw new Error(
          `Expected baseline step ${index} to land on "${expected.pathname}", received "${pathname}"`,
        )
      }
      if (expected.page !== undefined && search.page !== expected.page) {
        throw new Error(
          `Expected baseline step ${index} search.page to be ${expected.page}, received ${String(search.page)}`,
        )
      }
    }
    await finishBatch()

    next = () => {
      const step = steps[stepIndex % steps.length]!
      stepIndex += 1
      return step()
    }
  }

  function after() {
    unmount?.()
    container?.remove()
    unsub()
    cleanupScrollRestorationListeners()
    destroyHistory()
    unsub = () => {}
    cleanupScrollRestorationListeners = () => {}
    destroyHistory = () => {}
    unmount = undefined
    container = undefined
  }

  function tick() {
    return next()
  }

  return {
    before,
    tick,
    finishBatch,
    after,
  }
}
