import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drainResponse } from './bench-utils.ts'
import { observeRequests, survivors } from './retention.ts'
import type { EarlyHintsEvent } from '@tanstack/react-start/server'

const dynamic: EarlyHintsEvent = {
  phase: 'dynamic',
  hints: [],
  links: [],
  allHints: [],
  allLinks: [],
}

test('distinguishes growth, the latest request and its displacement', () => {
  const live = { deref: () => ({}) }
  const gone = { deref: () => undefined }
  assert.equal(survivors([live, gone, live]), '2 (oldest #1)')
  assert.equal(survivors([gone, gone, live]), '1 (oldest #3)')
  assert.equal(survivors([gone, gone, gone]), '0')
})

test('missing observation fails and cancels the unread response', async () => {
  let cancelled = false
  const probe = observeRequests(
    {
      fetch: () =>
        new Response(
          new ReadableStream({
            cancel() {
              cancelled = true
            },
          }),
        ),
    },
    () => ({}),
  )
  await assert.rejects(
    probe.fetch(new Request('http://localhost')),
    /Missing dynamic Early Hints/,
  )
  assert.ok(cancelled)
})

test('requires settled cleanup before inspecting a drained request', async () => {
  let cleanup: (settled: boolean) => void
  const router = {
    serverSsr: {
      onCleanup(listener: typeof cleanup) {
        cleanup = listener
      },
    },
  }
  const probe = observeRequests(
    {
      async fetch(_request, options) {
        await options!.onEarlyHints!(dynamic)
        return new Response('document')
      },
    },
    () => router,
  )
  await drainResponse(await probe.fetch(new Request('http://localhost')))
  cleanup!(false)
  assert.throws(
    () => probe.checkpoint('drained'),
    /Missing settled SSR cleanup/,
  )
})
