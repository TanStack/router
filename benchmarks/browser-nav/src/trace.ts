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
  /** Click input delay + processing + renderer work through that click's frame commit, ms. */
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
 * Match a trusted click to its trace entry. JS timestamps are coarsened;
 * pointerup often has the exact same timestamp as click.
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
      event.args?.data?.type === 'click' &&
      isNumber(event.ts) &&
      isNumber(event.pid) &&
      isNumber(event.tid) &&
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
  const tasks = events.filter(
    (event) =>
      event.ph === 'X' &&
      event.name === 'RunTask' &&
      mainThreads.has(`${event.pid}:${event.tid}`) &&
      isNumber(event.ts) &&
      isNumber(event.dur),
  ) as Array<TraceEvent & { ts: number; dur: number }>

  return clicks.map(({ clickAt, paint }) => {
    const candidates = timings.filter(
      (event) => Math.abs(event.args!.data!.timeStamp! - clickAt) <= 0.5,
    )
    const click = candidates[0]
    if (!click || candidates.length !== 1) {
      return { busy: null, workToCommit: null }
    }
    const pageTasks = tasks.filter(
      (task) => task.pid === click.pid && task.tid === click.tid,
    )
    const {
      timeStamp,
      processingStart,
      processingEnd,
      commitFinishTime,
      duration,
    } = click.args!.data!
    // Trace clock (µs) = performance.now() (ms) × 1000 + offset, per page.
    const offset = click.ts! - timeStamp! * 1000
    const toTrace = (ms: number) => offset + ms * 1000
    if (
      !isNumber(processingStart) ||
      !isNumber(processingEnd) ||
      processingStart < timeStamp! ||
      processingEnd < processingStart ||
      !pageTasks.some(
        (task) =>
          task.ts < toTrace(processingEnd) &&
          task.ts + task.dur > toTrace(processingStart),
      )
    ) {
      return { busy: null, workToCommit: null }
    }
    const busy =
      paint === null
        ? null
        : busyTime(pageTasks, click.ts!, toTrace(clickAt + paint)) / 1000
    if (
      !isNumber(commitFinishTime) ||
      !isNumber(duration) ||
      commitFinishTime < processingEnd ||
      commitFinishTime > timeStamp! + duration + 0.001
    ) {
      return { busy, workToCommit: null }
    }
    // Earlier events in the interaction can precede the click by an arbitrary
    // idle gap. Count only this click, then the union of subsequent tasks.
    const workToCommit =
      processingEnd -
      timeStamp! +
      busyTime(pageTasks, toTrace(processingEnd), toTrace(commitFinishTime)) /
        1000
    return { busy, workToCommit }
  })
}
