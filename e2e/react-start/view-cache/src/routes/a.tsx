import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/a')({
  loader: () => ({
    renderedOn: typeof window === 'undefined' ? 'server' : 'client',
  }),
  component: Page,
})

function Page() {
  const { renderedOn } = Route.useLoaderData()
  const [count, setCount] = useState(0)
  useTrack('a')
  return (
    <section data-testid="a-view" data-loaded-on={renderedOn}>
      <h1>Page a</h1>
      <input aria-label="Page a input" />
      <button data-testid="a-counter" onClick={() => setCount((c) => c + 1)}>
        count: {count}
      </button>
    </section>
  )
}
