import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/t4')({
  validateSearch: (search: Record<string, unknown>) => ({
    q: String(search.q ?? ''),
  }),
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  const { nonce } = Route.useLoaderData()
  return <RoutePage id="t4" nonce={nonce} />
}
