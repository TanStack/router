import { createFileRoute } from '@tanstack/react-router'
import { bench, delay } from '../../../shared/bench-client.ts'
import { MountedRoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/fs')({
  // Data arrives 20 ms after the loader starts, like a fast API call.
  loader: () => bench.loader(() => delay(20)),
  component: Page,
})

function Page() {
  Route.useLoaderData()
  return <MountedRoutePage id="fs" />
}
