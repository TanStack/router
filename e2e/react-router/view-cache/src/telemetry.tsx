import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react'
import { useRouterState } from '@tanstack/react-router'
import type { AnyRouter } from '@tanstack/react-router'

export interface NavSample {
  from: string
  to: string
  trigger: 'click' | 'programmatic'
  /** Input (click or `navigate()`) until React committed the new route. */
  commitMs: number
  /** Input until the new route was painted (Element Timing `renderTime`). */
  paintMs: number
  /**
   * Input until the route's content was painted, including Suspense data.
   * Only for routes with `staticData.measureReady`, which render `<ReadyMark />`.
   */
  readyMs?: number
  /**
   * Event Timing duration of the click (input → first frame after its
   * handlers, the basis of INP). `undefined` below the API's 16 ms minimum
   * and for `navigate()` calls. It can end before an async route commit.
   */
  eventMs?: number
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
  /** Resolved navigations whose sample is still waiting for its paint. */
  inFlight: 0,
}

declare module '@tanstack/react-router' {
  interface StaticDataRouteOption {
    /** The route renders `<ReadyMark />`; samples wait for its paint. */
    measureReady?: boolean
  }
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

type PendingNav = {
  t0: number
  from: string
  trigger: NavSample['trigger']
  mounts: number
  effects: number
  /** Set by the first `NavMarker` committed after the input. */
  marker?: string
  commitAt?: number
  /** Set by the first `<ReadyMark />` committed after the input. */
  ready?: string
  onReady?: () => void
}

let pending: PendingNav | undefined
// Outlives `pending`: `onResolved` can fire before the marker's layout effect.
let committing: PendingNav | undefined

function start(trigger: NavSample['trigger'], t0 = performance.now()) {
  pending = {
    t0,
    from: location.pathname + location.search,
    trigger,
    mounts: sum(telemetry.mounts),
    effects: sum(telemetry.effects),
  }
  committing = pending
}

/** Event Timing click durations keyed by `startTime` (the event timestamp). */
const clickDurations = new Map<number, number>()

const paints = new Map<string, number>()
const paintWaiters = new Map<string, (renderTime: number) => void>()

function onMarkerPaint(id: string, renderTime: number) {
  const resolve = paintWaiters.get(id)
  if (resolve) {
    paintWaiters.delete(id)
    resolve(renderTime)
  } else {
    paints.set(id, renderTime)
  }
}

/** Resolves with the marker's paint time, or `undefined` if none arrives. */
function markerPaint(id: string, timeoutMs = 1000) {
  const known = paints.get(id)
  if (known !== undefined) {
    paints.delete(id)
    return Promise.resolve(known)
  }
  return new Promise<number | undefined>((resolve) => {
    paintWaiters.set(id, resolve)
    setTimeout(() => {
      paintWaiters.delete(id)
      resolve(undefined)
    }, timeoutMs)
  })
}

let markerSeq = 0

function MarkerText({ label }: { label: string }) {
  const [id] = useState(() => `tsr-nav-${++markerSeq}`)
  useLayoutEffect(() => {
    if (committing && !committing.marker) {
      committing.marker = id
      committing.commitAt = performance.now()
    }
  }, [id])
  return (
    <span
      id={id}
      className="nav-marker"
      {...({ elementtiming: 'tsr-nav' } as object)}
    >
      {label}
    </span>
  )
}

/**
 * Remounts once per committed leaf match. It renders outside every
 * `<Activity>` boundary, in the same commit as the route, so its layout effect
 * and Element Timing entry time the navigation even when a hidden view is
 * revealed (revealed elements never report Element Timing again).
 */
export function NavMarker() {
  const leaf = useRouterState({ select: (s) => s.matches.at(-1)?.id ?? '' })
  return <MarkerText key={leaf} label={leaf} />
}

let readyId: string | undefined
let readySeq = 0
const readyListeners = new Set<() => void>()
const subscribeReady = (listener: () => void) => {
  readyListeners.add(listener)
  return () => readyListeners.delete(listener)
}

/**
 * Marks the route's content as ready when it mounts or is revealed (layout
 * effects re-run on reveal, but not in hidden prerenders). Render it after
 * the content, inside its Suspense boundary.
 */
export function ReadyMark() {
  useLayoutEffect(() => {
    readyId = `tsr-ready-${++readySeq}`
    if (committing && !committing.ready) {
      committing.ready = readyId
      committing.onReady?.()
    }
    readyListeners.forEach((listener) => listener())
  }, [])
  return null
}

/**
 * Remounts once per `<ReadyMark />`, outside every `<Activity>` boundary. The
 * store update from the mark's layout effect re-renders it synchronously, so
 * it paints in the same frame as the content it marks.
 */
export function ReadyMarker() {
  const id = useSyncExternalStore(subscribeReady, () => readyId)
  return id ? (
    <span
      key={id}
      id={id}
      className="nav-marker ready-marker"
      {...({ elementtiming: 'tsr-ready' } as object)}
    >
      ready
    </span>
  ) : null
}

/** Resolves when `p` saw a `<ReadyMark />`, or after `timeoutMs`. */
function readyOf(p: PendingNav, timeoutMs: number) {
  return new Promise<string | undefined>((resolve) => {
    if (p.ready) {
      resolve(p.ready)
      return
    }
    const timer = setTimeout(() => resolve(p.ready), timeoutMs)
    p.onReady = () => {
      clearTimeout(timer)
      resolve(p.ready)
    }
  })
}

const sampleWaiters = new Set<(sample: NavSample) => void>()
export const nextSample = () =>
  new Promise<NavSample>((resolve) => sampleWaiters.add(resolve))

export function installTelemetry(router: AnyRouter) {
  window.__telemetry = telemetry
  window.__router = router

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as Array<
      PerformanceEntry & { identifier: string; id: string; renderTime: number }
    >) {
      if (entry.identifier === 'tsr-nav' || entry.identifier === 'tsr-ready') {
        onMarkerPaint(entry.id, entry.renderTime)
      }
    }
  }).observe({ type: 'element', buffered: true })

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.name === 'click') {
        clickDurations.set(entry.startTime, entry.duration)
      }
    }
  }).observe({
    type: 'event',
    durationThreshold: 16,
  } as PerformanceObserverInit)

  document.addEventListener(
    'click',
    (event) => {
      if ((event.target as Element).closest('a[href]')) {
        start('click', event.timeStamp)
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
    telemetry.inFlight++
    requestAnimationFrame(() =>
      requestAnimationFrame(async () => {
        // Double-rAF fallback when no marker remounted (same leaf match).
        const frameAt = performance.now()
        const to = location.pathname + location.search
        const paintAt = p.marker && (await markerPaint(p.marker))
        const ready =
          router.state.matches.at(-1)?.staticData.measureReady &&
          (await readyOf(p, 10_000))
        const readyAt = ready && (await markerPaint(ready))
        const sample: NavSample = {
          from: p.from,
          to,
          trigger: p.trigger,
          commitMs: (p.commitAt ?? frameAt) - p.t0,
          paintMs: (paintAt || frameAt) - p.t0,
          readyMs: readyAt ? readyAt - p.t0 : undefined,
          eventMs: clickDurations.get(p.t0),
          mounts: sum(telemetry.mounts) - p.mounts,
          effects: sum(telemetry.effects) - p.effects,
          domNodes: document.getElementsByTagName('*').length,
        }
        telemetry.navs.push(sample)
        telemetry.inFlight--
        console.info(
          `[TanStack Router view cache] ${sample.from} → ${sample.to}: click→paint ${sample.paintMs.toFixed(1)} ms,${sample.readyMs ? ` ready ${sample.readyMs.toFixed(1)} ms,` : ''} commit ${sample.commitMs.toFixed(1)} ms, event ${sample.eventMs ?? '≤16'} ms, mounts ${sample.mounts}, effects ${sample.effects}, DOM ${sample.domNodes}`,
        )
        sampleWaiters.forEach((resolve) => resolve(sample))
        sampleWaiters.clear()
        notify()
      }),
    )
  })
}
