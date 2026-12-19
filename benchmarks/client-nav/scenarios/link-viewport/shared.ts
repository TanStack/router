/**
 * Shared definition of the `link-viewport` scenario: mounting and unmounting
 * a list of `preload="viewport"` Links. Each step navigates between `/`, which
 * renders no viewport Links, and `/list`, which renders VIEWPORT_LINK_COUNT
 * of them, so every tick either starts or stops observing the whole list.
 *
 * jsdom has no `IntersectionObserver`, and Links skip viewport observation
 * without one, so the scenario installs a minimal deterministic stub for its
 * lifetime. The stub never reports intersections: no preload runs, and the
 * measured work is the Links' observer setup and teardown. The three framework
 * apps consume these constants so the workload is identical modulo the
 * rendering layer.
 */
import type { ScenarioStep } from '../harness'

export const VIEWPORT_LINK_COUNT = 200

export const itemIds = Array.from({ length: VIEWPORT_LINK_COUNT }, (_, index) =>
  String(index + 1),
)

export const viewportLinkClass = 'viewport-link'
export const homeMarker = 'home'
export const listMarker = 'list'

interface StepDef {
  testId: string
  marker: string
  /** Expected number of mounted viewport Links after the step. */
  linkCount: number
}

export const stepDefs: ReadonlyArray<StepDef> = [
  // 1. home -> list: every viewport Link mounts and starts observing.
  { testId: 'go-list', marker: listMarker, linkCount: VIEWPORT_LINK_COUNT },
  // 2. list -> home: every viewport Link unmounts and stops observing.
  { testId: 'go-home', marker: homeMarker, linkCount: 0 },
]

export const initialUrl = '/'

export const scenarioSteps: ReadonlyArray<ScenarioStep> = stepDefs.map(
  (step) => step.testId,
)

const stubThresholds: ReadonlyArray<number> = [0]

/**
 * Minimal `IntersectionObserver` that never invokes its callback, installed
 * only between `before()` and `after()`. Measured iterations only count
 * observations, so per-Link and shared observers pay the same stub cost.
 * During the untimed warm-up lap the stub also records targets, so each step
 * can check that every mounted viewport Link is observed exactly once and
 * released on unmount, whether through `unobserve` or `disconnect`. Teardown
 * checks that no observation remains.
 */
export function createViewportObserverStub() {
  let tracking = false
  let live = 0
  const counts = { observed: 0, released: 0 }
  let previous = { ...counts }
  const liveTargets = new Set<Element>()

  class StubIntersectionObserver implements IntersectionObserver {
    readonly root = null
    readonly rootMargin: string
    readonly scrollMargin = '0px'
    readonly thresholds = stubThresholds
    private observed = 0
    private targets?: Set<Element>

    constructor(
      _callback: IntersectionObserverCallback,
      options?: IntersectionObserverInit,
    ) {
      this.rootMargin = options?.rootMargin ?? '0px'
    }

    observe(target: Element) {
      this.observed++
      live++
      if (tracking) {
        counts.observed++
        ;(this.targets ??= new Set()).add(target)
        liveTargets.add(target)
      }
    }

    unobserve(target: Element) {
      this.observed--
      live--
      if (tracking) {
        counts.released++
        this.targets?.delete(target)
        liveTargets.delete(target)
      }
    }

    disconnect() {
      live -= this.observed
      if (tracking) {
        counts.released += this.observed
        this.targets?.forEach((target) => liveTargets.delete(target))
        this.targets?.clear()
      }
      this.observed = 0
    }

    takeRecords(): Array<IntersectionObserverEntry> {
      return []
    }
  }

  const globals = globalThis as { IntersectionObserver?: unknown }
  let original: PropertyDescriptor | undefined
  let installed = false

  function uninstall() {
    if (!installed) {
      return
    }
    installed = false
    tracking = false
    if (original) {
      Object.defineProperty(globals, 'IntersectionObserver', original)
    } else {
      delete globals.IntersectionObserver
    }
  }

  function assertStepResult(stepIndex: number, container: HTMLElement) {
    const step = stepDefs[stepIndex]!

    const marker = container.querySelector('[data-testid="page-state"]')
    if (marker?.textContent !== step.marker) {
      throw new Error(
        `Expected page marker "${step.marker}" after step ${stepIndex}, received "${marker?.textContent}"`,
      )
    }

    const links = container.querySelectorAll(`a.${viewportLinkClass}`)
    if (links.length !== step.linkCount) {
      throw new Error(
        `Expected ${step.linkCount} viewport link(s) after step ${stepIndex}, received ${links.length}`,
      )
    }

    // Mounting observes each new Link once; unmounting releases each of them.
    const observed = counts.observed - previous.observed
    const released = counts.released - previous.released
    const expectedReleased = VIEWPORT_LINK_COUNT - step.linkCount
    previous = { ...counts }
    if (
      observed !== step.linkCount ||
      released !== expectedReleased ||
      live !== step.linkCount ||
      liveTargets.size !== step.linkCount ||
      Array.from(links).some((link) => !liveTargets.has(link))
    ) {
      throw new Error(
        `Expected each of the ${step.linkCount} mounted viewport link(s) to be observed once and ${expectedReleased} release(s) after step ${stepIndex}, received ${observed} observe(s), ${released} release(s) and ${liveTargets.size} observed target(s)`,
      )
    }
  }

  return {
    assertStepResult,
    /** Installs the stub around a scenario's mounted lifetime. */
    wrap<T extends { before: () => Promise<void>; after: () => void }>(
      scenario: T,
    ): T {
      return {
        ...scenario,
        async before() {
          original = Object.getOwnPropertyDescriptor(
            globals,
            'IntersectionObserver',
          )
          globals.IntersectionObserver = StubIntersectionObserver
          installed = true
          tracking = true
          live = 0
          liveTargets.clear()
          previous = { ...counts }
          try {
            await scenario.before()
          } catch (error) {
            uninstall()
            throw error
          }
          tracking = false
        },
        after() {
          try {
            scenario.after()
          } finally {
            uninstall()
          }
          if (live !== 0) {
            throw new Error(
              `Expected no observed viewport targets after teardown, received ${live}`,
            )
          }
        },
      }
    },
  }
}

// One lap through the 2-step sequence (mount, then unmount the list) per
// benchmark iteration.
export const ticksPerIteration = stepDefs.length

export const benchOptions = {
  warmupIterations: 50,
  time: 10_000,
  throws: true,
}
