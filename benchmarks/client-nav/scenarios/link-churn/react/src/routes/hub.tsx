import { Outlet, createFileRoute } from '@tanstack/react-router'
import {
  Link,
  future,
  linkProps,
  track,
} from '../../../../../react/linkVariants'
import {
  hubItemIds,
  hubRelativeTestId,
  validateHubSearch,
} from '../../../shared'

export const Route = createFileRoute('/hub')({
  validateSearch: validateHubSearch,
  component: HubLayout,
})

// Layout Links stay mounted while the hub leaves change.
function HubLinks() {
  return (
    <div>
      {hubItemIds.map((id) => {
        const page = Number(id)
        return (
          <div key={id}>
            <Link
              {...(track ? { active: linkProps.normal } : {})}
              to="/hub/detail/$id"
              params={{ id }}
            >
              {`Detail ${id}`}
            </Link>
            <Link
              to="/hub/detail/$id"
              params={{ id }}
              {...(future
                ? track
                  ? { active: linkProps.selected }
                  : {}
                : {
                    activeOptions: { exact: true },
                    activeProps: { className: 'active-link' },
                  })}
            >
              {`Detail ${id} exact`}
            </Link>
            <Link
              to="/hub/list"
              search={{ page }}
              {...(future
                ? track
                  ? { active: linkProps.list }
                  : {}
                : {
                    activeOptions: { includeSearch: false },
                    activeProps: { className: 'active-link' },
                  })}
            >
              {`List page ${id}`}
            </Link>
            <Link
              {...(track ? { active: linkProps.normal } : {})}
              to="/hub/list"
              search={(prev) => ({ ...prev, page })}
            >
              {`List keep ${id}`}
            </Link>
            <Link
              {...(track ? { active: linkProps.normal } : {})}
              to="."
              search={(prev) => ({ ...prev, page })}
              data-testid={id === '1' ? hubRelativeTestId : undefined}
            >
              {`Here page ${id}`}
            </Link>
          </div>
        )
      })}
    </div>
  )
}

function HubLayout() {
  return (
    <section>
      <HubLinks />
      <Outlet />
    </section>
  )
}
