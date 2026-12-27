import { Link, createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/n')({
  loader: () => bench.loader(),
  component: Page,
})

// The viewport Link mounts with this page, so `/e` is preloaded on every visit.
function Page() {
  const { nonce } = Route.useLoaderData()
  return (
    <>
      <RoutePage id="n" nonce={nonce} />
      <Link to="/e" preload="viewport" data-testid="to-e">
        viewport
      </Link>
    </>
  )
}
