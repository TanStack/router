import { Suspense } from 'react'
import { Await, createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useTrack } from '../telemetry'

let calls = 0
const slowValueFn = createServerFn({ method: 'GET' }).handler(async () => {
  await new Promise((r) => setTimeout(r, 300))
  return `deferred value #${++calls}`
})

export const Route = createFileRoute('/deferred')({
  loader: () => ({ slow: slowValueFn() }),
  component: Deferred,
})

function Deferred() {
  const { slow } = Route.useLoaderData()
  useTrack('deferred')
  return (
    <section data-testid="deferred-view">
      <h1>Deferred</h1>
      <Suspense fallback={<p data-testid="deferred-fallback">loading…</p>}>
        <Await promise={slow}>
          {(value) => <p data-testid="deferred-value">{value}</p>}
        </Await>
      </Suspense>
    </section>
  )
}
