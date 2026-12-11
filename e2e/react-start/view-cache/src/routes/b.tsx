import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/b')({
  loader: () => ({
    renderedOn: typeof window === 'undefined' ? 'server' : 'client',
  }),
  component: Page,
})

function Page() {
  const { renderedOn } = Route.useLoaderData()
  const [count, setCount] = useState(0)
  useTrack('b')
  return (
    <section data-testid="b-view" data-loaded-on={renderedOn}>
      <h1>Page b</h1>
      <input aria-label="Page b input" />
      <button data-testid="b-counter" onClick={() => setCount((c) => c + 1)}>
        count: {count}
      </button>
    </section>
  )
}
