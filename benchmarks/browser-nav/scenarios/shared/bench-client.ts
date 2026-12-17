import { splitRequests } from './split-requests.ts'
import type { AnyRouter } from '@tanstack/react-router'
import type { ClickRecord } from '../../src/protocol.ts'

// In-page collector, bundled into every scenario app. Uses only public router
// APIs and standard performance observers, so baseline and candidate run the
// same instrumentation.

interface PaintEntry extends PerformanceEntry {
  identifier: string
  paintTime: number
  presentationTime?: number
}

interface Pending {
  seq: number
  click: number
  firstRaf: number | null
  frame: number | null
  beforeNavigate: number | null
  loaderStart: number | null
  loaderEnd: number | null
  aborted: number | null
  preload: Preload | null
  resolved: number | null
  rendered: number | null
  commit: number | null
  paint: number | null
  present: number | null
  marker: { id: string; nonce: number } | null
}

interface Preload {
  path: string
  start: number
  end: number | null
}

/** The parts of TanStack Router's loader context the collector reads. */
interface LoaderContext {
  preload: boolean
  abortController: AbortController
  location: { pathname: string }
}

const records: Array<Pending> = []
/** Preload loader runs since the last click. */
let preloads: Array<Preload> = []
const byNonce = new Map<number, Pending>()
const softNavs: Array<{ start: number; paint: number; interactionId: number }> =
  []
const clickEvents: Array<{
  interactionId: number
  start: number
  duration: number
  processingStart: number
  processingEnd: number
}> = []
let pending: Pending | null = null
let seq = 0
let nonces = 0
let ready = false
// Read once: link navigations drop the query string.
const params = new URLSearchParams(location.search)
const inject = params.get('inject')
const overlay = window.__TSR_BENCH_OVERLAY__ === true || params.has('overlay')
const now = () => performance.now()

function variantLabel() {
  return (
    document
      .querySelector('meta[name="tsr-bench-variant"]')
      ?.getAttribute('content') ?? 'unknown'
  )
}

function observe(
  type: string,
  callback: (entries: Array<any>) => void,
  options: { durationThreshold?: number } = {},
) {
  if (!PerformanceObserver.supportedEntryTypes.includes(type)) {
    return
  }
  const observer = new PerformanceObserver((list) =>
    callback(list.getEntries()),
  )
  observer.observe({
    type,
    buffered: true,
    ...options,
  } as PerformanceObserverInit)
  drain.push(() => callback(observer.takeRecords()))
}

const drain: Array<() => void> = []

function signalReady() {
  const frames: Array<number> = []
  const tick = (time: number) => {
    frames.push(time)
    if (frames.length < 11) {
      requestAnimationFrame(tick)
      return
    }
    const deltas = frames
      .slice(1)
      .map((time, i) => time - frames[i]!)
      .sort((a, b) => a - b)
    window.__tsrBenchSignal?.({
      type: 'ready',
      variant: variantLabel(),
      frameInterval: deltas[deltas.length >> 1]!,
      display: {
        devicePixelRatio: window.devicePixelRatio,
        visibility: document.visibilityState,
        focused: document.hasFocus(),
      },
    })
  }
  requestAnimationFrame(tick)
}

function matchingTime<T extends { start: number }>(
  entries: Array<T>,
  time: number,
) {
  const matches = entries.filter((entry) => Math.abs(entry.start - time) <= 0.5)
  return matches.length === 1 ? matches[0] : undefined
}

export type SplitVisit = NonNullable<ClickRecord['split']> & { chunk: string }

function collect(
  splitVisit?: (id: string) => SplitVisit | undefined,
): Array<ClickRecord> {
  for (const flush of drain) {
    flush()
  }
  const resources = performance.getEntriesByType(
    'resource',
  ) as Array<PerformanceResourceTiming>
  const page = records.splice(0)
  const visits = splitVisit
    ? page.map((record) =>
        record.marker ? splitVisit(record.marker.id) : undefined,
      )
    : undefined
  const imports =
    visits && page.length
      ? splitRequests(
          resources,
          page[0]!.click,
          visits.map((visit) => visit?.chunk),
        )
      : undefined
  return page.map((record, index) => {
    const since = (time: number | null) =>
      time === null ? null : time - record.click
    const until = page[index + 1]?.click ?? Infinity
    const visit = visits?.[index]
    const js = (
      imports?.[index] ??
      resources.filter(
        (entry) =>
          new URL(entry.name).pathname.endsWith('.js') &&
          entry.startTime >= record.click &&
          entry.startTime < until,
      )
    ).map((entry) => ({
      name: new URL(entry.name).pathname,
      transferSize: entry.transferSize,
      wait: entry.responseStart - entry.requestStart,
      start: entry.startTime - record.click,
      end: entry.responseEnd - record.click,
    }))
    const event = matchingTime(clickEvents, record.click)
    const softNav = event
      ? softNavs.find((entry) => entry.interactionId === event.interactionId)
      : matchingTime(softNavs, record.click)
    return {
      seq: record.seq,
      markerId: record.marker?.id ?? null,
      paint: since(record.paint),
      present: since(record.present),
      commit: since(record.commit),
      loaderStart: since(record.loaderStart),
      loaderEnd: since(record.loaderEnd),
      aborted: since(record.aborted),
      preloadStart: since(record.preload?.start ?? null),
      preloadEnd: since(record.preload?.end ?? null),
      firstRaf: since(record.firstRaf),
      frame: record.frame,
      beforeNavigate: since(record.beforeNavigate),
      resolved: since(record.resolved),
      rendered: since(record.rendered),
      softNav: softNav ? softNav.paint - softNav.start : null,
      clickDuration: event?.duration ?? null,
      inputDelay: event ? event.processingStart - event.start : null,
      processing: event ? event.processingEnd - event.processingStart : null,
      presentationDelay: event
        ? event.start + event.duration - event.processingEnd
        : null,
      clickAt: record.click,
      ...(visit && {
        split: {
          hover: visit.hover - record.click,
          calls: visit.calls,
          source: visit.source,
        },
      }),
      js,
    }
  })
}

/** A fetch-like wait for scenario loaders; like fetch, it rejects when aborted. */
export function delay(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal!.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export const bench = {
  install(
    router: AnyRouter,
    splitVisit?: (id: string) => SplitVisit | undefined,
  ) {
    if (!PerformanceObserver.supportedEntryTypes.includes('element')) {
      throw new Error('The benchmark requires Element Timing')
    }
    performance.setResourceTimingBufferSize(10_000)
    window.__tsrBench = { collect: () => collect(splitVisit) }

    addEventListener(
      'click',
      (event) => {
        const target =
          event.isTrusted && event.target instanceof Element
            ? event.target.closest('a, button')
            : null
        if (!target) {
          return
        }
        const path = target instanceof HTMLAnchorElement ? target.pathname : ''
        const preload =
          preloads.filter((entry) => entry.path === path).at(-1) ?? null
        preloads = []
        const record: Pending = {
          seq: ++seq,
          click: event.timeStamp,
          firstRaf: null,
          frame: null,
          beforeNavigate: null,
          loaderStart: null,
          loaderEnd: null,
          aborted: null,
          preload,
          resolved: null,
          rendered: null,
          commit: null,
          paint: null,
          present: null,
          marker: null,
        }
        pending = record
        records.push(record)
        requestAnimationFrame((first) => {
          // Use execution time for ordering, but the frame clock for cadence.
          record.firstRaf = now()
          requestAnimationFrame((second) => {
            record.frame = second - first
          })
        })
      },
      { capture: true },
    )

    router.subscribe('onBeforeNavigate', () => {
      if (pending) {
        pending.beforeNavigate ??= now()
      }
    })
    router.subscribe('onResolved', () => {
      if (pending) {
        pending.resolved ??= now()
      }
    })
    router.subscribe('onRendered', () => {
      if (!ready) {
        ready = true
        signalReady()
      } else if (pending) {
        pending.rendered ??= now()
      }
    })

    observe('element', (entries: Array<PaintEntry>) => {
      for (const entry of entries) {
        const nonce = Number(entry.identifier.split('#')[1])
        const record = byNonce.get(nonce)
        if (
          !record?.marker ||
          entry.identifier !== `${record.marker.id}#${record.marker.nonce}`
        ) {
          continue
        }
        byNonce.delete(nonce)
        if (!Number.isFinite(entry.paintTime)) {
          throw new Error(
            'Element Timing paintTime is unavailable; renderTime is not a paint timestamp',
          )
        }
        record.paint = entry.paintTime
        record.present = entry.presentationTime ?? null
        if (overlay) {
          showInOverlay(record)
        }
        window.__tsrBenchSignal?.({ type: 'done', seq: record.seq })
      }
    })
    observe('soft-navigation', (entries) => {
      for (const entry of entries) {
        if (Number.isFinite(entry.paintTime)) {
          softNavs.push({
            interactionId: entry.interactionId,
            start: entry.startTime,
            paint: entry.paintTime,
          })
        }
      }
    })
    // 16 ms is the minimum threshold; the default (104 ms) would drop
    // nearly every navigation.
    observe(
      'event',
      (entries) => {
        for (const entry of entries) {
          if (entry.name === 'click' && entry.interactionId) {
            clickEvents.push({
              interactionId: entry.interactionId,
              start: entry.startTime,
              duration: entry.duration,
              processingStart: entry.processingStart,
              processingEnd: entry.processingEnd,
            })
          }
        }
      },
      { durationThreshold: 16 },
    )
  },

  /**
   * Route loader body: records timing and returns the nonce that keys the
   * route's Marker. Pass the loader's own work to time it: `loaderEnd` is set
   * when that work (sync or async) settles. Pass the loader context to record
   * aborts and to keep preloads apart from the click being measured.
   */
  loader(
    work?: () => unknown,
    context?: LoaderContext,
  ): { nonce: number } | Promise<{ nonce: number }> {
    const nonce = ++nonces
    const record = context?.preload ? null : pending
    const preload: Preload | null = context?.preload
      ? { path: context.location.pathname, start: now(), end: null }
      : null
    if (preload) {
      preloads.push(preload)
    }
    if (record) {
      record.loaderStart ??= now()
      byNonce.set(nonce, record)
    }
    // Only aborts while the loader runs: TanStack Router also aborts the
    // controller of a match it drops after a completed navigation.
    const signal = record ? context?.abortController.signal : undefined
    const onAbort = () => {
      record!.aborted ??= now()
    }
    if (signal?.aborted) {
      onAbort()
    } else {
      signal?.addEventListener('abort', onAbort, { once: true })
    }
    const settle = () => {
      signal?.removeEventListener('abort', onAbort)
      if (record) {
        record.loaderEnd = now()
      }
      if (preload) {
        preload.end = now()
      }
    }
    const end = () => {
      settle()
      return { nonce }
    }
    const afterWork = (promise: Promise<unknown>) =>
      promise.then(end, (error: unknown) => {
        settle()
        throw error
      })
    const result = work?.()
    if (inject === 'spin') {
      const until = now() + 3
      while (now() < until) {
        // selftest: a known 3 ms of main-thread work
      }
    }
    if (inject === 'frame') {
      // selftest: a known one-frame delay under any scheduling policy
      return new Promise((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve(afterWork(Promise.resolve(result))),
          ),
        )
      })
    }
    return result instanceof Promise ? afterWork(result) : end()
  },

  /**
   * Marker nonce for a route that may render cached loader data (default
   * caching): keyed to the click that mounted the route, not to a loader run.
   */
  mount(): number {
    const nonce = ++nonces
    if (pending) {
      byNonce.set(nonce, pending)
    }
    return nonce
  },

  /** Called from the Marker's layout effect when a route's DOM is committed. */
  commit(markerId: string, nonce: number) {
    const record = byNonce.get(nonce)
    if (!record || record.commit !== null) {
      return
    }
    record.commit = now()
    record.marker = { id: markerId, nonce }
  },
}

const history = new Map<string, Array<Record<string, number>>>()

/** What the navigation fetched: no JS, JS from the network, or JS from the HTTP cache. */
function fetchState(record: Pending) {
  const js = (
    performance.getEntriesByType('resource') as Array<PerformanceResourceTiming>
  ).filter(
    (entry) =>
      new URL(entry.name).pathname.endsWith('.js') &&
      record.commit !== null &&
      entry.startTime >= record.click &&
      entry.startTime <= record.commit,
  )
  if (!js.length) {
    return 'no JS fetched'
  }
  return js.some((entry) => entry.transferSize > 0)
    ? `${js.length} JS from network`
    : `${js.length} JS from HTTP cache`
}

function showInOverlay(record: Pending) {
  const metrics: Record<string, number> = {}
  const add = (name: string, time: number | null) => {
    if (time !== null) {
      metrics[name] = Math.round((time - record.click) * 10) / 10
      performance.measure(`tsr:click→${name}`, {
        start: record.click,
        end: time,
      })
    }
  }
  add('loaderStart', record.loaderStart)
  add('commit', record.commit)
  add('paint', record.paint)
  add('present', record.present)
  const route = record.marker!.id
  const routeHistory = [...(history.get(route) ?? []), metrics]
  history.set(route, routeHistory)
  const frameBeforeCommit =
    record.firstRaf !== null &&
    record.commit !== null &&
    record.firstRaf < record.commit
  const frameBeforeLoader =
    record.firstRaf !== null &&
    record.loaderStart !== null &&
    record.firstRaf < record.loaderStart
  console.table({
    route,
    ...metrics,
    frameBeforeLoader,
    frameBeforeCommit,
  })

  let box = document.getElementById('tsr-bench-overlay')
  if (!box) {
    box = document.createElement('pre')
    box.id = 'tsr-bench-overlay'
    box.style.cssText =
      'position:fixed;right:8px;bottom:8px;margin:0;padding:8px;font:12px/1.4 monospace;background:#111d;color:#fff;border-radius:6px;z-index:9999;pointer-events:none'
    document.body.append(box)
  }
  const medianOf = (name: string) => {
    const values = routeHistory
      .map((entry) => entry[name])
      .filter((value): value is number => value !== undefined)
      .sort((a, b) => a - b)
    return values.length ? values[values.length >> 1] : undefined
  }
  const lines = [
    `${variantLabel()} · route ${route} · ${fetchState(record)}`,
    `(medians over ${routeHistory.length} visits of this route)`,
  ]
  for (const name of ['paint', 'present', 'commit', 'loaderStart']) {
    lines.push(
      `${name.padEnd(11)} ${String(metrics[name] ?? '–').padStart(7)} ms  median ${medianOf(name) ?? '–'}`,
    )
  }
  lines.push(`frame before loader: ${frameBeforeLoader ? 'yes' : 'no'}`)
  lines.push(`frame before commit: ${frameBeforeCommit ? 'yes' : 'no'}`)
  box.textContent = lines.join('\n')
}
