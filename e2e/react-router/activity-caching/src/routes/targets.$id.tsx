import { createFileRoute } from '@tanstack/react-router'
import { sleep } from '../api'
import { count, useTrack } from '../telemetry'

export const Route = createFileRoute('/targets/$id')({
  loader: async ({ params }) => {
    count(`loader:target:${params.id}`)
    await sleep(20)
    return { id: params.id }
  },
  // One view per target, so each link can prerender its own.
  remountDeps: ({ params }) => params,
  component: Target,
})

function Target() {
  const { id } = Route.useLoaderData()
  const mountNo = useTrack(`target:${id}`)
  return (
    <section data-testid={`target-${id}`}>
      <h1>
        Target {id} (mount #{mountNo})
      </h1>
    </section>
  )
}
