import { createFileRoute } from '@tanstack/react-router'
import { bench, delay } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/list-b')({
  // Data arrives 20 ms after the loader starts, like a fast API call.
  loader: () => bench.loader(() => delay(20)),
  component: Page,
})

function Page() {
  const { nonce } = Route.useLoaderData()
  return <RoutePage id="b" nonce={nonce} />
}
