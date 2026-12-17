import { createFileRoute } from '@tanstack/react-router'
import { Link, linkProps, track } from '../../../../../react/linkVariants'
import { detailMarker } from '../../../shared'

export const Route = createFileRoute('/hub/detail/$id')({
  component: DetailPage,
})

function DetailPage() {
  const params = Route.useParams()

  return (
    <main>
      <p data-testid="page-state">{detailMarker(params.id)}</p>
      <Link {...(track ? { active: linkProps.normal } : {})} to="/hub/list">
        Back to list
      </Link>
      <Link
        {...(track ? { active: linkProps.normal } : {})}
        to="/hub/detail/$id"
        params={{ id: String(Number(params.id) + 1) }}
      >
        Next
      </Link>
      <Link {...(track ? { active: linkProps.normal } : {})} to="/other">
        Elsewhere
      </Link>
    </main>
  )
}
