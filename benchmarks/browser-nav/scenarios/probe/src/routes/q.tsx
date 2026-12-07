import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/q')({
  validateSearch: (search: Record<string, unknown>) => ({
    x: Number(search.x ?? 0),
  }),
  loaderDeps: ({ search }) => ({ x: search.x }),
  loader: () => bench.loader(),
  component: Page,
})

function Page() {
  const { nonce } = Route.useLoaderData()
  return <RoutePage id="q" nonce={nonce} />
}
