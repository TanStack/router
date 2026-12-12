import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/repo/issues/')({
  head: () => ({ meta: [{ title: 'Issues' }] }),
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  return <RoutePage id="list" nonce={Route.useLoaderData().nonce} />
}
