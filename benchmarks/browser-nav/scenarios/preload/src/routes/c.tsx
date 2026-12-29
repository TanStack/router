import { createFileRoute } from '@tanstack/react-router'
import { bench, delay } from '../../../shared/bench-client.ts'
import { MountedRoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/c')({
  loader: (context) => bench.loader(() => delay(100), context),
  component: Page,
})

// Keyed to the click that mounted it: a preloaded page renders without a
// loader run after the click.
function Page() {
  Route.useLoaderData()
  return <MountedRoutePage id="c" />
}
