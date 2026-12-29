import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { MountedRoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/n')({
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  Route.useLoaderData()
  return <MountedRoutePage id="n" />
}
