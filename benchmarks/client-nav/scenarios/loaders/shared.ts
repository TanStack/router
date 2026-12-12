/**
 * Shared definition of the `loaders` scenario: deterministic loader data
 * derivation, the click sequence, and per-step sanity assertions. The three
 * framework apps consume these builders so the workload is identical modulo
 * the rendering layer.
 *
 * Isolates: client loader dispatch — always-stale re-runs (staleTime 0),
 * pure cache hits (staleTime 1e9), loaderDeps-keyed caching,
 * router.invalidate(), and useLoaderData selector subscriptions.
 */

import type { ScenarioStep } from '../harness'

export interface LoaderItem {
  id: string
  name: string
  value: number
  flag: boolean
}

const offsets = { fresh: 20_000, cached: 40_000, deps: 60_000 }
const itemCount = 50

export function makeLoaderData(
  kind: keyof typeof offsets,
  id: string | number,
) {
  const label = `${kind}-${id}`
  const start = offsets[kind] + Number(id) * itemCount
  const items: Array<LoaderItem> = []
  let checksum = 0

  for (let index = 0; index < itemCount; index++) {
    const value = start + index
    const flag = value % 3 === 0
    checksum += value + Number(flag)
    items.push({
      id: `${label}-${index}`,
      name: `Item ${index} of ${label}`,
      value,
      flag,
    })
  }

  return { items, checksum }
}

export function normalizePage(value: unknown) {
  const page = Number(value)
  return Number.isFinite(page) && page > 0 ? Math.trunc(page) : 1
}

export function freshMarkerText(id: string) {
  return `f-${id}-${makeLoaderData('fresh', id).checksum}`
}

export function cachedMarkerText(id: string) {
  return `c-${id}-${makeLoaderData('cached', id).checksum}`
}

export function depsMarkerText(page: number) {
  return `d-${page}-${makeLoaderData('deps', page).checksum}`
}

export const steps: ReadonlyArray<ScenarioStep> = [
  'go-fresh-1',
  'go-fresh-2',
  'go-cached-1',
  'go-cached-2',
  'go-deps-1',
  'go-deps-2',
  // Invalidates the currently matched routes (the deps route), re-running its
  // loader with unchanged deps. Note: this also marks the cached fresh/cached
  // matches invalid, so each of those loaders re-runs once per lap on its next
  // visit — deterministic, identical work every lap.
  { type: 'invalidate' },
  'go-home',
]

interface ExpectedState {
  testId: string
  text?: string
}

const expectedStates: ReadonlyArray<ExpectedState> = [
  { testId: 'fresh-state', text: freshMarkerText('1') },
  { testId: 'fresh-state', text: freshMarkerText('2') },
  { testId: 'cached-state', text: cachedMarkerText('1') },
  { testId: 'cached-state', text: cachedMarkerText('2') },
  { testId: 'deps-state', text: depsMarkerText(1) },
  { testId: 'deps-state', text: depsMarkerText(2) },
  // After invalidate the deps loader re-ran with the same deps.
  { testId: 'deps-state', text: depsMarkerText(2) },
  { testId: 'home-state' },
]

export function assertStepResult(stepIndex: number, container: HTMLElement) {
  const expected = expectedStates[stepIndex]!
  const element = container.querySelector(`[data-testid="${expected.testId}"]`)

  if (!element) {
    throw new Error(
      `Expected marker "${expected.testId}" to exist after step ${stepIndex}`,
    )
  }

  if (expected.text !== undefined && element.textContent !== expected.text) {
    throw new Error(
      `Expected marker "${expected.testId}" to read "${expected.text}" after step ${stepIndex}, received "${element.textContent}"`,
    )
  }
}

// Two laps through the 8-step sequence per benchmark iteration.
export const ticksPerIteration = 16

export const benchOptions = {
  warmupIterations: 100,
  time: 10_000,
  throws: true,
}
