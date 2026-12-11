import { useEffect, useState, useSyncExternalStore } from 'react'
import type { AnyRouter } from '@tanstack/react-router'

export interface NavSample {
  from: string
  to: string
  trigger: 'click' | 'programmatic'
  /** Input (click or `navigate()`) until TanStack Router resolved the navigation. */
  jsMs: number
  /** Input until the second animation frame after resolution (≈ next paint). */
  paintMs: number
  /** Route components mounted (not revealed) during the navigation. */
  mounts: number
  /** Tracked effects executed during the navigation. */
  effects: number
  domNodes: number
}

/** Global, test-readable telemetry. Exposed as `window.__telemetry`. */
export const telemetry = {
  mounts: {} as Record<string, number>,
  effects: {} as Record<string, number>,
  counts: {} as Record<string, number>,
  effectLog: [] as Array<string>,
  navs: [] as Array<NavSample>,
}

declare global {
  interface Window {
    __telemetry: typeof telemetry
    __router: AnyRouter
  }
}

const listeners = new Set<() => void>()
let version = 0
const notify = () => {
  version++
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Re-renders the caller whenever telemetry changes. */
export const useTelemetryVersion = () =>
  useSyncExternalStore(subscribe, () => version)

const add = (record: Record<string, number>, key: string) =>
  (record[key] = (record[key] ?? 0) + 1)

export function count(key: string) {
  const value = add(telemetry.counts, key)
  queueMicrotask(notify)
  return value
}

/**
 * Counts real mounts (lazy state initializer, which `<Activity>` reveals do
 * not re-run) and effect executions (which reveals do re-run).
 * Returns this instance's mount number.
 */
export function useTrack(name: string) {
  const [mountNo] = useState(() => add(telemetry.mounts, name))
  useEffect(() => {
    add(telemetry.effects, name)
    queueMicrotask(notify)
  }, [name])
  return mountNo
}

const sum = (record: Record<string, number>) =>
  Object.values(record).reduce((a, b) => a + b, 0)

let pending:
  | {
      t0: number
      from: string
      trigger: NavSample['trigger']
      mounts: number
      effects: number
    }
  | undefined

function start(trigger: NavSample['trigger']) {
  pending = {
    t0: performance.now(),
    from: location.pathname + location.search,
    trigger,
    mounts: sum(telemetry.mounts),
    effects: sum(telemetry.effects),
  }
}

const sampleWaiters = new Set<(sample: NavSample) => void>()
export const nextSample = () =>
  new Promise<NavSample>((resolve) => sampleWaiters.add(resolve))

export function installTelemetry(router: AnyRouter) {
  window.__telemetry = telemetry
  window.__router = router

  document.addEventListener(
    'click',
    (event) => {
      if ((event.target as Element).closest('a[href]')) {
        start('click')
      }
    },
    true,
  )

  router.subscribe('onBeforeNavigate', () => {
    if (!pending) {
      start('programmatic')
    }
  })

  router.subscribe('onResolved', () => {
    const p = pending
    if (!p) {
      return
    }
    pending = undefined
    const jsMs = performance.now() - p.t0
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const sample: NavSample = {
          from: p.from,
          to: location.pathname + location.search,
          trigger: p.trigger,
          jsMs,
          paintMs: performance.now() - p.t0,
          mounts: sum(telemetry.mounts) - p.mounts,
          effects: sum(telemetry.effects) - p.effects,
          domNodes: document.getElementsByTagName('*').length,
        }
        telemetry.navs.push(sample)
        console.info(
          `[TanStack Router view cache] ${sample.from} → ${sample.to}: click→paint ${sample.paintMs.toFixed(1)} ms, JS ${sample.jsMs.toFixed(1)} ms, mounts ${sample.mounts}, effects ${sample.effects}, DOM ${sample.domNodes}`,
        )
        sampleWaiters.forEach((resolve) => resolve(sample))
        sampleWaiters.clear()
        notify()
      }),
    )
  })
}
