import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/guard/a')({
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  const { nonce } = Route.useLoaderData()
  return <RoutePage id="ga" nonce={nonce} />
}
