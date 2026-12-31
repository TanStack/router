import * as React from 'react'
import { ClientOnly, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/tabs/$tab')({
  component: Tab,
})

function Tab() {
  const { tab } = Route.useParams()
  const [clicks, setClicks] = React.useState(0)

  return (
    <section data-testid={`${tab}-tab`}>
      <ClientOnly>
        <span data-testid="hydrated" />
      </ClientOnly>
      <button onClick={() => setClicks(clicks + 1)}>
        {`The ${tab} tab was clicked ${clicks} times`}
      </button>
    </section>
  )
}
