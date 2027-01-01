import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createWorkloadGroup } from './scenarios/request-churn/shared.ts'
import type { AnyRouter } from '@tanstack/react-router'
import type { ServerEntry } from '@tanstack/react-start/server-entry'

type Router = {
  serverSsr?: Pick<NonNullable<AnyRouter['serverSsr']>, 'onCleanup'>
}

export function survivors(refs: Array<Pick<WeakRef<object>, 'deref'>>) {
  let count = 0
  let oldest = 0
  for (const [index, ref] of refs.entries()) {
    if (ref.deref()) {
      count++
      oldest ||= index + 1
    }
  }
  return count ? `${count} (oldest #${oldest})` : '0'
}

export function observeRequests(
  handler: ServerEntry,
  getRouter: () => Router | Promise<Router>,
) {
  const requests: Array<WeakRef<Request>> = []
  const routers: Array<WeakRef<Router>> = []
  const states: Array<WeakRef<object>> = []
  const responses: Array<WeakRef<Response>> = []
  let held: Router | undefined
  let settled = 0

  async function observeRouter() {
    const router = await getRouter()
    const ssr = router.serverSsr
    assert(
      ssr,
      'Could not observe attached SSR state during dynamic Early Hints',
    )
    if (!routers.length) {
      held = router
    }
    routers.push(new WeakRef(router))
    states.push(new WeakRef(ssr))
    ssr.onCleanup((done) => {
      if (done) {
        settled++
      }
    })
  }

  return {
    async fetch(request: Request) {
      let observed: Promise<void> | undefined
      const response = await handler.fetch(request, {
        onEarlyHints({ phase }) {
          if (phase === 'dynamic') {
            observed = observeRouter()
          }
          return observed
        },
      })
      // The hook is fire-and-forget. Surface lookup errors to the caller too.
      try {
        assert(
          observed,
          'Missing dynamic Early Hints; use a production SSR build',
        )
        await observed
        assert(response.body, 'Expected a document response body')
      } catch (error) {
        await response.body?.cancel()
        throw error
      }
      requests.push(new WeakRef(request))
      responses.push(new WeakRef(response))
      return response
    },
    checkpoint(phase: string) {
      assert(requests.length, 'No document requests observed')
      assert.equal(
        routers.length,
        requests.length,
        'Expected one router per request',
      )
      assert.equal(settled, requests.length, 'Missing settled SSR cleanup')
      if (held) {
        assert(
          routers[0]!.deref() === held,
          'Held router control was not observed',
        )
        assert(!held.serverSsr, 'SSR state still attached after cleanup')
        held = undefined
      }
      return {
        phase,
        settled,
        request: survivors(requests),
        router: survivors(routers),
        serverSsr: survivors(states),
        response: survivors(responses),
      }
    },
  }
}

if (import.meta.main) {
  const gc = global.gc
  assert(gc, 'Run the SSR retention diagnostic with node --expose-gc')
  const { getRouterInstance } = await import('@tanstack/react-start')
  const app = new URL(
    './scenarios/request-churn/react/dist/server/server.js',
    import.meta.url,
  )
  const { default: handler }: { default: ServerEntry } = await import(app.href)
  const probe = observeRequests(handler, getRouterInstance)
  const batch = createWorkloadGroup('react', probe).workloads[0]!
  const sample = async (phase: string) => {
    // Creating or dereferencing a WeakRef keeps its target alive until this job ends.
    for (let i = 0; i < 5; i++) {
      await setImmediate()
      gc()
    }
    return probe.checkpoint(phase)
  }

  const run = async () => {
    await batch.run()
    // Read the last responses, which the benchmark keeps open.
    await batch.after?.()
  }

  await run()
  const rows = [await sample('holding router #1'), await sample('released')]
  for (let i = 0; i < 2; i++) {
    await run()
    rows.push(await sample('more requests'))
  }
  // Fresh, fully consumed requests, without adding them to the tracked cohort.
  const untracked = createWorkloadGroup('react', handler)
  await untracked.sanity()
  rows.push(await sample('after displacement'))
  console.table(rows)

  // Old-generation objects and everything they hold outlive minor collections.
  // The latest request can still be in use, so don't collect after each one.
  // The median barely moves when V8 runs a major collection in one of the batches.
  const left: Array<number> = []
  for (let i = 0; i < 21; i++) {
    const before = process.memoryUsage().heapUsed
    for (let j = 0; j < 16; j++) {
      await untracked.sanity()
    }
    await setImmediate()
    gc({ type: 'minor' })
    left.push((process.memoryUsage().heapUsed - before) / 16)
  }
  const median = left.sort((a, b) => a - b)[10]!
  console.log(
    `${(median / 1000).toFixed(1)} kB per request left after minor collections`,
  )
}
