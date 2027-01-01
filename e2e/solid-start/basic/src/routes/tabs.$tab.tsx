import { createSignal } from 'solid-js'
import { ClientOnly, createFileRoute } from '@tanstack/solid-router'

export const Route = createFileRoute('/tabs/$tab')({
  component: Tab,
})

function Tab() {
  const params = Route.useParams()
  const [clicks, setClicks] = createSignal(0)

  return (
    <section data-testid={`${params().tab}-tab`}>
      <ClientOnly>
        <span data-testid="hydrated" />
      </ClientOnly>
      <button onClick={() => setClicks((clicks) => clicks + 1)}>
        {`The ${params().tab} tab was clicked ${clicks()} times`}
      </button>
    </section>
  )
}
