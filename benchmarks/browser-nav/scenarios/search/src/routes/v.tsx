import { createFileRoute } from '@tanstack/react-router'
import { MountedRoutePage } from '../../../shared/Marker.tsx'
import { useRouteHash } from '../route-hash.ts'

export const Route = createFileRoute('/v')({
  validateSearch: (search: Record<string, unknown>) => ({
    x: Number(search.x ?? 0),
  }),
  component: Page,
})

// No loader: the page renders the search param and the hash, and keys its
// Marker to them.
function Page() {
  const x = Route.useSearch({ select: (search) => search.x })
  const hash = useRouteHash('/v')
  return <MountedRoutePage key={`${x}#${hash}`} id="v" />
}
