import { Outlet, createRootRoute, useMatchRoute } from '@tanstack/react-router'
import {
  Link,
  future,
  linkProps,
  track,
} from '../../../../../react/linkVariants'
import {
  itemIds,
  matchProbeIds,
  stepItemIds,
  variantSearch,
} from '../../../shared'

export const Route = createRootRoute({
  component: RootComponent,
})

function StatusPanel() {
  const matchRoute = useMatchRoute()

  return (
    <aside>
      {matchProbeIds.map((id) => (
        <span key={id}>
          {matchRoute({ to: '/items/$id', params: { id } }) ? `on-${id}` : ''}
        </span>
      ))}
      {/* Static probes use the setup-scoped matchRoute instead of
          <MatchRoute>: vue-router's MatchRoute creates an undisposed watcher
          per render (one leaked subscription per navigation), so all three
          apps use useMatchRoute for cross-framework parity. */}
      <span>{matchRoute({ to: '/' }) ? 'at-home' : ''}</span>
      <span>{matchRoute({ to: '/about' }) ? 'at-about' : ''}</span>
      <span>{matchRoute({ to: '/', fuzzy: true }) ? 'under-root' : ''}</span>
      <span>
        {matchRoute({ to: '/about', fuzzy: true }) ? 'under-about' : ''}
      </span>
      <span>
        {matchRoute({ to: '/about', includeSearch: true })
          ? 'about-search'
          : ''}
      </span>
    </aside>
  )
}

function LinkGrid() {
  return (
    <div>
      {itemIds.map((id) => (
        <div key={id}>
          <Link
            {...(track ? { active: linkProps.normal } : {})}
            to="/items/$id"
            params={{ id }}
            data-testid={stepItemIds.includes(id) ? `go-item-${id}` : undefined}
          >
            {`Item ${id}`}
          </Link>
          <Link
            to="/items/$id"
            params={{ id }}
            {...(future
              ? track
                ? { active: linkProps.grid }
                : {}
              : {
                  activeOptions: { exact: true },
                  activeProps: { className: 'active-link' },
                  inactiveProps: { className: 'inactive-link' },
                })}
          >
            {`Item ${id} exact`}
          </Link>
          <Link
            to="/items/$id"
            params={{ id }}
            search={variantSearch}
            {...(future
              ? track
                ? { active: linkProps.search }
                : {}
              : { activeOptions: { includeSearch: false } })}
          >
            {`Item ${id} search`}
          </Link>
          <Link
            {...(track ? { active: linkProps.normal } : {})}
            to="/items/$id"
            params={{ id }}
            hash={`section-${id}`}
          >
            {`Item ${id} hash`}
          </Link>
          <Link
            to="/items/$id"
            params={{ id }}
            {...(future
              ? track
                ? { active: linkProps.exact }
                : {}
              : { activeOptions: { exact: true } })}
          >
            {future && !track
              ? `Item ${id} off`
              : ({ isActive }) =>
                  isActive ? `Item ${id} on` : `Item ${id} off`}
          </Link>
        </div>
      ))}
    </div>
  )
}

function RootComponent() {
  return (
    <>
      <nav>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/"
          data-testid="go-home"
        >
          Home
        </Link>
        <Link
          {...(track ? { active: linkProps.normal } : {})}
          to="/about"
          data-testid="go-about"
        >
          About
        </Link>
      </nav>
      <StatusPanel />
      <LinkGrid />
      <Outlet />
    </>
  )
}
