// Trace-derived metrics for `--trace` runs.
//
// `workToCommit` is adapted from e18e/framework-performance
// (packages/stats-generator/src/benchmarks/shared/interaction-work.ts),
// https://github.com/e18e/framework-performance, under its MIT License:
//
// Copyright (c) 2025 e18e
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

interface TraceEvent {
  name?: string
  ph?: string
  pid?: number
  tid?: number
  ts?: number
  dur?: number
  args?: {
    name?: string
    data?: {
      type?: string
      interactionId?: number
      timeStamp?: number
      duration?: number
      processingStart?: number
      processingEnd?: number
      commitFinishTime?: number
    }
  }
}

export interface TraceMetrics {
  /** Renderer main-thread busy time from the click to the marker paint, ms. */
  busy: number | null
  /** Input delay + processing + rendering work until the interaction's first frame commits, ms. */
  workToCommit: number | null
}

/** Total length of the union of the intervals, clipped to [from, to]. */
export function busyTime(
  tasks: ReadonlyArray<{ ts: number; dur: number }>,
  from: number,
  to: number,
) {
  const intervals = tasks
    .map(({ ts, dur }) => [Math.max(ts, from), Math.min(ts + dur, to)] as const)
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0])
  let busy = 0
  let current: [number, number] | undefined
  for (const [start, end] of intervals) {
    if (current && start <= current[1]) {
      current[1] = Math.max(current[1], end)
      continue
    }
    if (current) {
      busy += current[1] - current[0]
    }
    current = [start, end]
  }
  if (current) {
    busy += current[1] - current[0]
  }
  return busy
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/**
 * Matches each click (by its `performance.now()` timestamp, within 0.5 ms; JS
 * timestamps are coarsened while trace timestamps are not) to its trace
 * interaction and computes busy time and work to commit.
 */
export function analyzeTrace(
  trace: { traceEvents?: Array<TraceEvent> },
  clicks: ReadonlyArray<{ clickAt: number; paint: number | null }>,
): Array<TraceMetrics> {
  const events = trace.traceEvents ?? []
  const timings = events.filter(
    (event) =>
      event.name === 'EventTiming' &&
      event.ph === 'b' &&
      isNumber(event.ts) &&
      isNumber(event.pid) &&
      isNumber(event.args?.data?.timeStamp),
  )
  const mainThreadEvents = events.filter(
    (event) =>
      event.ph === 'M' &&
      event.name === 'thread_name' &&
      event.args?.name === 'CrRendererMain',
  )
  const mainThreads = new Set(
    mainThreadEvents.map((event) => `${event.pid}:${event.tid}`),
  )
  const renderers = new Set(mainThreadEvents.map((event) => event.pid))
  const tasks = events.filter(
    (event) =>
      event.ph === 'X' &&
      event.name === 'RunTask' &&
      mainThreads.has(`${event.pid}:${event.tid}`) &&
      isNumber(event.ts) &&
      isNumber(event.dur),
  ) as Array<TraceEvent & { ts: number; dur: number; pid: number }>

  return clicks.map(({ clickAt, paint }) => {
    const candidates = timings.filter(
      (event) => Math.abs(event.args!.data!.timeStamp! - clickAt) <= 0.5,
    )
    const click =
      candidates.find((event) => event.args?.data?.type === 'click') ??
      candidates[0]
    // Without the renderer's main thread there is no work to count, not zero.
    if (!click || !renderers.has(click.pid)) {
      return { busy: null, workToCommit: null }
    }
    const pid = click.pid!
    // Trace clock (µs) = performance.now() (ms) × 1000 + offset, per page.
    const offset = click.ts! - click.args!.data!.timeStamp! * 1000
    const toTrace = (ms: number) => offset + ms * 1000
    const pageTasks = tasks.filter((task) => task.pid === pid)

    const busy =
      paint === null
        ? null
        : busyTime(pageTasks, toTrace(clickAt), toTrace(clickAt + paint)) / 1000

    // Merge the Event Timing entries of the interaction (pointerdown/up, click).
    const interactionId = click.args?.data?.interactionId
    const entries = interactionId
      ? timings.filter(
          (event) =>
            event.pid === pid &&
            event.args?.data?.interactionId === interactionId,
        )
      : [click]
    let start = Infinity
    let end = -Infinity
    let processingStart = Infinity
    let processingEnd = -Infinity
    let commitFinish: number | undefined
    for (const entry of entries) {
      const data = entry.args!.data!
      if (
        !isNumber(data.duration) ||
        !isNumber(data.processingStart) ||
        !isNumber(data.processingEnd)
      ) {
        continue
      }
      start = Math.min(start, toTrace(data.timeStamp!))
      end = Math.max(end, toTrace(data.timeStamp! + data.duration))
      processingStart = Math.min(processingStart, toTrace(data.processingStart))
      processingEnd = Math.max(processingEnd, toTrace(data.processingEnd))
      if (isNumber(data.commitFinishTime)) {
        commitFinish = Math.max(
          commitFinish ?? -Infinity,
          toTrace(data.commitFinishTime),
        )
      }
    }
    const commitBoundary =
      end <= processingEnd
        ? end
        : commitFinish === undefined || commitFinish <= processingEnd
          ? undefined
          : Math.min(commitFinish, end)
    const workToCommit =
      !isNumber(start) || commitBoundary === undefined
        ? null
        : (processingStart -
            start +
            (processingEnd - processingStart) +
            busyTime(pageTasks, processingEnd, commitBoundary)) /
          1000
    return { busy, workToCommit }
  })
}
