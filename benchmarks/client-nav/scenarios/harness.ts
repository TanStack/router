import {
  createBrowserHistory,
  createMemoryHistory,
  type RouterHistory,
} from '@tanstack/history'
import { JSDOM } from 'jsdom'
import { getRequiredLink, waitForRequiredLink } from '../setup-helpers.ts'

export interface ScenarioRouter {
  state: { matches: ReadonlyArray<unknown> }
  load: () => Promise<void>
  subscribe: (eventType: 'onRendered', callback: () => void) => () => void
  navigate: (options: any) => Promise<void>
  preloadRoute: (options: any) => Promise<any>
  invalidate: () => Promise<void>
  history: {
    back: () => void
    forward: () => void
    go: (index: number) => void
  }
}

export interface MountedScenarioApp {
  router: ScenarioRouter
  unmount: () => void
}

/**
 * A single benchmark step. Plain strings are link-click steps (the common
 * case). Steps that change the router location (`click`, `navigate`, `back`,
 * `forward`, `go`) are awaited through the router's `onRendered` event; steps
 * that do background work (`hover`, `preload`, `invalidate`) are awaited
 * through a fixed number of 0ms timer hops so the loop stays deterministic.
 * A `click` that starts background work as well takes both (`settleHops`).
 */
export type ScenarioStep =
  | string
  | {
      type: 'click'
      testId: string
      /** Route-local links must be queried again after each remount. */
      transient?: boolean
      /**
       * Fixed number of 0ms timer hops after `onRendered`, for a click that
       * leaves work running which the router does not await before it
       * renders, such as the background reload of a stale cached match. The
       * next step would otherwise start while that work is pending, and
       * whether it still completes would depend on the number of microtasks
       * a router revision needs.
       */
      settleHops?: number
      /**
       * Optional post-render settle predicate for steps that trigger work
       * finishing after `onRendered` (e.g. deferred data resolving through a
       * Suspense boundary). The step keeps taking 0ms timer hops until the
       * predicate returns true (bounded, throws when exceeded).
       */
      isSettled?: () => boolean
    }
  | {
      /**
       * Dispatches a single `mouseover` on the link, which triggers
       * `preload: 'intent'` exactly once in every adapter: React synthesizes
       * `mouseEnter` from `mouseover`, and Solid/Vue attach a native
       * `mouseover` preload handler. (Solid/Vue also listen to `mouseenter` —
       * dispatching both events would run the preload pipeline twice for them
       * but only once for React.) Then settles via counted 0ms hops.
       */
      type: 'hover'
      testId: string
      settleHops?: number
    }
  | {
      /**
       * Runs app work that leaves the router location unchanged, such as
       * mounting or unmounting a list of Links. `run` must resolve only after
       * that work has rendered.
       */
      type: 'run'
      run: () => void | Promise<void>
    }
  | { type: 'navigate'; getOptions: () => object }
  | { type: 'preload'; getOptions: () => object; settleHops?: number }
  | { type: 'invalidate'; settleHops?: number }
  | { type: 'back' }
  | { type: 'forward' }
  | { type: 'go'; delta: number }

/** How many `onRendered` events a step causes. */
function rendersOf(step: ScenarioStep) {
  return typeof step !== 'string' &&
    (step.type === 'hover' || step.type === 'preload' || step.type === 'run')
    ? 0
    : 1
}

/**
 * One macrotask turn via `setImmediate` rather than `setTimeout(0)`: both
 * yield deterministically to the event loop (timers, MessageChannel, React's
 * Node scheduler), but a timer costs ~3-4 syscalls (timerfd + epoll) per hop
 * while an immediate costs ~1. CodSpeed excludes syscall time from the
 * measure — inconsistently past a threshold, which flagged the hop-heavy
 * benches as "skipped" — so the loop must stay syscall-lean.
 */
const timerHop = () =>
  new Promise<void>((resolve) => setImmediate(() => resolve()))

async function settle(hops: number) {
  for (let i = 0; i < hops; i++) {
    await timerHop()
  }
}

const MAX_SETTLE_HOPS = 100
const BATCH_SETTLE_HOPS = 4

/**
 * Close the batch at a deterministic macrotask boundary. Four fixed hops give
 * framework passive effects and scheduler callbacks time to run without
 * changing the amount of navigation work in the batch.
 */
async function finishBatch() {
  await settle(BATCH_SETTLE_HOPS)
}

async function settleUntil(isSettled: () => boolean, label: string) {
  for (let i = 0; i < MAX_SETTLE_HOPS; i++) {
    if (isSettled()) {
      return
    }
    await timerHop()
  }
  throw new Error(
    `Step "${label}" did not settle within ${MAX_SETTLE_HOPS} timer hops`,
  )
}

/**
 * Reroute zero-delay `window.setTimeout` calls onto `setImmediate` for the
 * duration of the benchmark. jsdom delivers history traversals through two
 * nested `window.setTimeout(0)` tasks; Node clamps those to 1ms of wall
 * time, so with nothing else pending the event loop blocks in `epoll_wait`
 * until each timer expires — and that blocked wall-time is recorded as
 * highly variable syscall time (5-26ms across runs), enough for CodSpeed to
 * skip-warn the history benches. Zero-delay timeouts carry no ordering
 * semantics a check-phase immediate doesn't satisfy, and the suite's
 * conventions already forbid real-delay timers in measured code; non-zero
 * delays are passed through untouched.
 */
interface TimerWindow {
  setTimeout: typeof window.setTimeout
  clearTimeout: typeof window.clearTimeout
}

function patchZeroDelayTimeouts(targetWindow: TimerWindow) {
  const { setTimeout, clearTimeout } = targetWindow
  const immediates = new Map<number, NodeJS.Immediate>()
  // Negative ids cannot collide with real jsdom timer ids.
  let nextImmediateId = -2

  targetWindow.setTimeout = ((
    handler: (...handlerArgs: Array<any>) => void,
    delay?: number,
    ...args: Array<any>
  ) => {
    if (!delay) {
      const id = nextImmediateId--
      immediates.set(
        id,
        setImmediate(() => {
          immediates.delete(id)
          handler(...args)
        }),
      )
      return id
    }
    return setTimeout.call(targetWindow, handler, delay, ...args)
  }) as typeof targetWindow.setTimeout

  targetWindow.clearTimeout = ((id: number) => {
    const immediate = immediates.get(id)
    if (immediate) {
      clearImmediate(immediate)
      immediates.delete(id)
      return
    }
    clearTimeout.call(targetWindow, id)
  }) as typeof targetWindow.clearTimeout

  return () => {
    targetWindow.setTimeout = setTimeout
    targetWindow.clearTimeout = clearTimeout
  }
}

type ListenerTarget = Pick<
  EventTarget,
  'addEventListener' | 'removeEventListener'
>

/**
 * Scroll restoration installs page-lifetime listeners without a public router
 * dispose operation. Capture just those listeners while the router is created
 * so per-invocation routers do not remain reachable after teardown.
 */
function captureScrollRestorationListeners() {
  const captured: Array<{
    target: ListenerTarget
    type: string
    listener: EventListenerOrEventListenerObject | null
    options?: boolean | AddEventListenerOptions
  }> = []
  const patches: Array<{
    target: ListenerTarget
    addEventListener: ListenerTarget['addEventListener']
  }> = []

  const patch = (target: ListenerTarget, ...types: Array<string>) => {
    const originalAddEventListener = target.addEventListener
    patches.push({ target, addEventListener: originalAddEventListener })

    target.addEventListener = function (type, listener, options) {
      if (types.includes(type)) {
        captured.push({ target, type, listener, options })
      }
      originalAddEventListener.call(target, type, listener, options)
    }
  }

  patch(document, 'scroll')
  patch(globalThis, 'pagehide', 'pageshow')

  return {
    stop() {
      for (const entry of patches) {
        entry.target.addEventListener = entry.addEventListener
      }
    },
    cleanup() {
      for (const { target, type, listener, options } of captured) {
        target.removeEventListener(type, listener, options)
      }
    },
  }
}

interface ScenarioHistoryResource {
  history: RouterHistory
  timeoutWindow?: TimerWindow
  dispose: () => void
}

function createScenarioHistory(
  mode: NonNullable<ScenarioSetupOptions['historyMode']>,
  initialUrl: string,
): ScenarioHistoryResource {
  if (mode === 'browser') {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      url: new URL(initialUrl, 'http://localhost').href,
    })
    const history = createBrowserHistory({ window: dom.window })

    return {
      history,
      timeoutWindow: dom.window as unknown as TimerWindow,
      dispose() {
        history.destroy()
        dom.window.close()
      },
    }
  }

  const history = createMemoryHistory({ initialEntries: [initialUrl] })
  return {
    history,
    dispose: history.destroy,
  }
}

export interface ScenarioSetupOptions {
  frameworkLabel: string
  mount: (container: HTMLElement, history: RouterHistory) => MountedScenarioApp
  /**
   * Circular sequence of steps advanced by `tick()`. Link steps must target
   * links rendered from the start unless marked transient, no two
   * consecutive location-changing steps may target the same location (a
   * same-location click never triggers `onRendered`), and the sequence must
   * end at the starting location for the next lap.
   */
  steps: ReadonlyArray<ScenarioStep>
  /** Sanity check run once per step of every warm-up lap in `before()`. */
  assertAfterStep?: (
    stepIndex: number,
    container: HTMLElement,
    history: RouterHistory,
  ) => void
  /**
   * URL used to initialize the fresh history before mounting (default '/').
   * Scenarios whose router uses a `basepath` or an input rewrite must start on
   * an external URL that maps to their initial route.
   */
  initialUrl?: string
  /**
   * Browser history is reserved for the scenario that explicitly measures
   * browser history traversal. All other scenarios use fresh memory history.
   */
  historyMode?: 'memory' | 'browser'
  /**
   * Test id that must render before the warm-up lap. Needed by scenarios
   * whose steps click no links, so nothing else waits for the first render.
   */
  readyTestId?: string
}

function warnAboutDevMode(frameworkLabel: string) {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      `client-nav scenario benchmark is running without NODE_ENV=production; ${frameworkLabel} dev overhead will dominate results.`,
    )
  }
}

/**
 * Shared scenario runner: mounts the prebuilt app, then advances a circular
 * sequence of steps, synchronizing each step so its work is fully part of the
 * measured tick and steps cannot overlap.
 */
export function createScenarioSetup(options: ScenarioSetupOptions) {
  warnAboutDevMode(options.frameworkLabel)

  const notInitialized = () =>
    Promise.reject(new Error('Benchmark not initialized'))
  let next: () => Promise<void> = notInitialized
  let teardown: (() => void) | undefined
  let isChecked = false
  // Since the warm-up
  let steps = 0
  let renders = 0
  let isBatchFinished = false

  async function before() {
    try {
      await prepare()
    } catch (error) {
      dispose()
      throw error
    }
  }

  async function prepare() {
    const historyResource = createScenarioHistory(
      options.historyMode ?? 'memory',
      options.initialUrl ?? '/',
    )

    const restoreGlobalTimeouts = patchZeroDelayTimeouts(window)
    const restoreHistoryTimeouts = historyResource.timeoutWindow
      ? patchZeroDelayTimeouts(historyResource.timeoutWindow)
      : undefined

    const container = document.createElement('div')
    document.body.append(container)

    const previousRouter = self.__TSR_ROUTER__
    const capturedListeners = captureScrollRestorationListeners()
    let mounted: MountedScenarioApp | undefined
    let unsub: (() => void) | undefined
    teardown = () => {
      try {
        unsub?.()
        mounted?.unmount()
      } finally {
        if (!mounted || self.__TSR_ROUTER__ === mounted.router) {
          self.__TSR_ROUTER__ = previousRouter
        }
        container.remove()
        capturedListeners.cleanup()
        restoreHistoryTimeouts?.()
        restoreGlobalTimeouts()
        historyResource.dispose()
      }
    }
    try {
      mounted = options.mount(container, historyResource.history)
    } finally {
      capturedListeners.stop()
    }

    const { router } = mounted

    let resolveRendered: () => void = () => {}
    unsub = router.subscribe('onRendered', () => {
      renders++
      resolveRendered()
    })

    const cachedLinks = new Map<string, HTMLAnchorElement>()
    const rendered = () =>
      new Promise<void>((resolveNext) => {
        resolveRendered = resolveNext
      })

    const runStep = async (step: ScenarioStep) => {
      if (typeof step === 'string') {
        step = { type: 'click', testId: step }
      }

      switch (step.type) {
        case 'click': {
          const renderedPromise = rendered()
          const link = getRequiredLink(
            container,
            step.testId,
            step.transient ? undefined : cachedLinks,
          )
          link.dispatchEvent(
            new MouseEvent('click', {
              bubbles: true,
              cancelable: true,
              button: 0,
            }),
          )
          await renderedPromise
          if (step.settleHops) {
            await settle(step.settleHops)
          }
          if (step.isSettled) {
            await settleUntil(step.isSettled, `click ${step.testId}`)
          }
          return
        }
        case 'hover': {
          const link = getRequiredLink(container, step.testId, cachedLinks)
          link.dispatchEvent(
            new MouseEvent('mouseover', { bubbles: true, cancelable: true }),
          )
          await settle(step.settleHops ?? 4)
          return
        }
        case 'run': {
          await step.run()
          return
        }
        case 'navigate': {
          const renderedPromise = rendered()
          router.navigate(step.getOptions())
          await renderedPromise
          return
        }
        case 'preload': {
          await router.preloadRoute(step.getOptions())
          await settle(step.settleHops ?? 2)
          return
        }
        case 'invalidate': {
          await router.invalidate()
          await settle(step.settleHops ?? 2)
          return
        }
        case 'back': {
          const renderedPromise = rendered()
          router.history.back()
          await renderedPromise
          return
        }
        case 'forward': {
          const renderedPromise = rendered()
          router.history.forward()
          await renderedPromise
          return
        }
        case 'go': {
          const renderedPromise = rendered()
          router.history.go(step.delta)
          await renderedPromise
          return
        }
      }
    }

    // A step has to contain all of its work. Otherwise the next one overlaps it,
    // and how much of it is measured depends on the number of microtasks a
    // revision needs. This lap has filled caches like the measured ones, so it
    // also reloads stale data in the background.
    const checkSteps = async () => {
      for (const [index, step] of options.steps.entries()) {
        const expected = renders + rendersOf(step)
        await runStep(step)
        const { matches } = router.state
        await settle(BATCH_SETTLE_HOPS)
        if (renders !== expected || router.state.matches !== matches) {
          throw new Error(`Step ${index} ended before all of its work was done`)
        }
        options.assertAfterStep?.(index, container, historyResource.history)
      }
    }

    await router.load()

    const linkTestIds = new Set<string>()
    if (options.readyTestId) {
      linkTestIds.add(options.readyTestId)
    }
    for (const step of options.steps) {
      if (typeof step === 'string') {
        linkTestIds.add(step)
      } else if (
        (step.type === 'click' && !step.transient) ||
        step.type === 'hover'
      ) {
        linkTestIds.add(step.testId)
      }
    }
    for (const testId of linkTestIds) {
      await waitForRequiredLink(container, testId, cachedLinks)
    }

    // One warm-up lap that also sanity-checks each step's observable output,
    // so measurement starts from a known state.
    for (const [index, step] of options.steps.entries()) {
      await runStep(step)
      options.assertAfterStep?.(index, container, historyResource.history)
    }
    if (!isChecked) {
      await checkSteps()
      isChecked = true
    }
    await finishBatch()

    steps = 0
    renders = 0
    next = () => {
      const step = options.steps[steps % options.steps.length]!
      steps += 1
      return runStep(step)
    }
  }

  function dispose() {
    const run = teardown
    teardown = undefined
    isBatchFinished = false
    next = notInitialized
    run?.()
  }

  function assertRenders() {
    let expected = 0
    for (let index = 0; index < steps; index++) {
      expected += rendersOf(options.steps[index % options.steps.length]!)
    }
    if (renders !== expected) {
      throw new Error(
        `Expected ${expected} renders in ${steps} steps, received ${renders}`,
      )
    }
  }

  /** Throws if the measured steps did other work than the ones in the warm-up. */
  function after() {
    try {
      // A profile can stop at any step, and a failed step has its own error.
      if (isBatchFinished) {
        assertRenders()
      }
    } finally {
      dispose()
    }
  }

  function tick() {
    isBatchFinished = false
    return next()
  }

  return {
    before,
    tick,
    async finishBatch() {
      await finishBatch()
      isBatchFinished = true
    },
    after,
  }
}

export interface MountLoopSetupOptions {
  frameworkLabel: string
  mount: (container: HTMLElement, history: RouterHistory) => MountedScenarioApp
  /** Test id that must appear in the container before a mount counts as done. */
  readyTestId: string
  assertReady?: (container: HTMLElement) => void
}

/**
 * Mount-loop runner for cold-start scenarios: every tick creates a fresh
 * container, mounts the app (router creation included), waits for the initial
 * render to commit, then unmounts and cleans up.
 */
export function createMountLoopSetup(options: MountLoopSetupOptions) {
  warnAboutDevMode(options.frameworkLabel)

  async function tick() {
    const container = document.createElement('div')
    document.body.append(container)
    const history = createMemoryHistory({ initialEntries: ['/'] })

    const { router, unmount } = options.mount(container, history)

    try {
      await router.load()
      await settleUntil(
        () =>
          container.querySelector(`[data-testid="${options.readyTestId}"]`) !==
          null,
        `mount ${options.readyTestId}`,
      )
      options.assertReady?.(container)
    } finally {
      unmount()
      history.destroy()
      container.remove()
    }
  }

  return {
    before: async () => {},
    tick,
    finishBatch,
    after: () => {},
  }
}
