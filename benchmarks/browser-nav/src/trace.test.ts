import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeTrace, busyTime } from './trace.ts'

test('busyTime unions overlapping intervals within the window', () => {
  const tasks = [
    { ts: 0, dur: 10 },
    { ts: 5, dur: 10 },
    { ts: 30, dur: 10 },
  ]
  assert.equal(busyTime(tasks, 0, 100), 25)
  assert.equal(busyTime(tasks, 12, 35), 8)
})

// Trace clock is µs with an arbitrary origin; EventTiming carries the
// page-clock timeStamp with µs precision, the JS timestamp is coarsened.
const origin = 5_000_000
const traceEvents = [
  {
    ph: 'M',
    name: 'thread_name',
    pid: 1,
    tid: 7,
    args: { name: 'CrRendererMain' },
  },
  {
    name: 'EventTiming',
    ph: 'b',
    pid: 1,
    tid: 7,
    ts: origin + 100_026,
    args: {
      data: {
        type: 'click',
        interactionId: 9,
        timeStamp: 100.026,
        duration: 24,
        processingStart: 101,
        processingEnd: 103,
        commitFinishTime: 110,
      },
    },
  },
  // Click handler, rendering until the frame commit, then a deferred task.
  {
    ph: 'X',
    name: 'RunTask',
    pid: 1,
    tid: 7,
    ts: origin + 101_000,
    dur: 2_000,
  },
  {
    ph: 'X',
    name: 'RunTask',
    pid: 1,
    tid: 7,
    ts: origin + 106_000,
    dur: 3_000,
  },
  {
    ph: 'X',
    name: 'RunTask',
    pid: 1,
    tid: 7,
    ts: origin + 118_000,
    dur: 4_000,
  },
  // Another renderer thread is ignored.
  {
    ph: 'X',
    name: 'RunTask',
    pid: 1,
    tid: 8,
    ts: origin + 101_000,
    dur: 50_000,
  },
]

test('analyzeTrace matches clicks by nearest timeStamp and computes work', () => {
  const [metrics] = analyzeTrace({ traceEvents }, [
    { clickAt: 100.0000000476837, paint: 30 },
  ])
  // Busy: 2 + 3 + 4 ms between the click and the paint at 130 ms.
  assert.ok(Math.abs(metrics!.busy! - 9) < 1e-6)
  // Input delay 0.974 + processing 2 + rendering 3 (until commit at 110 ms).
  assert.ok(Math.abs(metrics!.workToCommit! - 5.974) < 1e-6)
})

test('analyzeTrace returns nulls when the renderer main thread is unknown', () => {
  const withoutMetadata = traceEvents.filter((event) => event.ph !== 'M')
  assert.deepEqual(
    analyzeTrace({ traceEvents: withoutMetadata }, [
      { clickAt: 100.0000000476837, paint: 30 },
    ]),
    [{ busy: null, workToCommit: null }],
  )
})

test('analyzeTrace returns nulls for unmatched clicks', () => {
  assert.deepEqual(
    analyzeTrace({ traceEvents }, [{ clickAt: 50, paint: 10 }]),
    [{ busy: null, workToCommit: null }],
  )
})

test('trace work starts at the click, not a previous pointer event or its idle gap', () => {
  const pointer = {
    name: 'EventTiming',
    ph: 'b',
    pid: 1,
    tid: 7,
    ts: origin + 60_000,
    args: {
      data: {
        type: 'pointerdown',
        interactionId: 9,
        timeStamp: 60,
        duration: 80,
        processingStart: 61,
        processingEnd: 62,
        commitFinishTime: 130,
      },
    },
  }
  const [result] = analyzeTrace({ traceEvents: [pointer, ...traceEvents] }, [
    { clickAt: 100, paint: 30 },
  ])
  assert.ok(Math.abs(result!.workToCommit! - 5.974) < 1e-6)
})

test('a nearby pointer event, ambiguous clicks, or missing tasks cannot establish renderer work', () => {
  const [thread, click, ...tasks] = traceEvents
  const pointer = {
    ...click,
    args: { data: { timeStamp: 100.026, type: 'pointerup' } },
  }
  for (const events of [
    [thread!, pointer, ...tasks],
    [...traceEvents, click!],
    [thread!, click!],
    [thread!, click!, tasks[2]!],
  ]) {
    assert.deepEqual(
      analyzeTrace({ traceEvents: events }, [{ clickAt: 100, paint: 15 }]),
      [{ busy: null, workToCommit: null }],
    )
  }
})
