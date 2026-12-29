import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/prime')({
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  const { nonce } = Route.useLoaderData()
  return <RoutePage id="prime" nonce={nonce} />
}
