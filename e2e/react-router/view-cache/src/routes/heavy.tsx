import { z } from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { HeavyGrid } from '../components'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/heavy')({
  validateSearch: z.object({ nodes: z.coerce.number().default(1500) }),
  component: Heavy,
})

function Heavy() {
  const { nodes } = Route.useSearch()
  const mountNo = useTrack('heavy')
  return (
    <section data-testid="heavy">
      <h1>
        Heavy: {nodes} nodes (mount #{mountNo})
      </h1>
      <HeavyGrid nodes={nodes} testId="heavy-grid" />
    </section>
  )
}
