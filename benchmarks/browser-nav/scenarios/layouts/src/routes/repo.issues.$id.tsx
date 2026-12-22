import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/repo/issues/$id')({
  head: ({ params }) => ({ meta: [{ title: `Issue ${params.id}` }] }),
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  return <RoutePage id="detail" nonce={Route.useLoaderData().nonce} />
}
