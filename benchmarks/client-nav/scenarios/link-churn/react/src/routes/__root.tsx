import { Outlet, createRootRoute } from '@tanstack/react-router'
import { Link, linkProps, track } from '../../../../../react/linkVariants'
import { sortedSearch } from '../../../shared'

export const Route = createRootRoute({
  component: RootComponent,
})

function RootComponent() {
  return (
    <>
      <nav>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/hub/list"
          data-testid="go-list"
        >
          List
        </Link>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/hub/list"
          search={sortedSearch}
          data-testid="go-list-sorted"
        >
          List sorted
        </Link>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/hub/detail/$id"
          params={{ id: '1' }}
          data-testid="go-detail-1"
        >
          Detail 1
        </Link>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/hub/detail/$id"
          params={{ id: '2' }}
          data-testid="go-detail-2"
        >
          Detail 2
        </Link>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/other"
          data-testid="go-other"
        >
          Other
        </Link>
      </nav>
      <Outlet />
    </>
  )
}
