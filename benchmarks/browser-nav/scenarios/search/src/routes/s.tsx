import { createFileRoute } from '@tanstack/react-router'
import { bench } from '../../../shared/bench-client.ts'
import { MountedRoutePage } from '../../../shared/Marker.tsx'
import { useRouteHash } from '../route-hash.ts'

export const Route = createFileRoute('/s')({
  validateSearch: (search: Record<string, unknown>) => ({
    a: Number(search.a ?? 0),
    b: Number(search.b ?? 0),
  }),
  // `a` re-runs the loader; `b` does not.
  loaderDeps: ({ search }) => ({ a: search.a }),
  loader: () => bench.loader(),
  component: Page,
})

// The Marker is keyed to the loader run, `b`, and the hash.
function Page() {
  const { nonce } = Route.useLoaderData()
  const b = Route.useSearch({ select: (search) => search.b })
  const hash = useRouteHash('/s')
  return <MountedRoutePage key={`${nonce}:${b}#${hash}`} id="s" />
}
