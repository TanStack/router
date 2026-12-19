import {
  Link,
  Outlet,
  createRootRoute,
  useLocation,
} from '@tanstack/react-router'
import { hover, idle, preloadPlan } from '@tanstack/react-router/triggers'
import { enter } from '../visits.ts'

export const Route = createRootRoute({ component: Root })

const plan = preloadPlan({ code: idle(), data: hover() })

function Root() {
  // Mount once, after the runner has applied CPU/network emulation.
  const primed = useLocation({
    select: (location) => location.pathname !== '/',
  })
  return (
    <>
      <nav>
        <Link to="/prime" data-testid="to-prime">
          prime
        </Link>
        {primed && (
          <>
            <Link
              to="/a"
              data-testid="to-a"
              preload={false}
              onPointerEnter={() => enter('a')}
            >
              none
            </Link>
            <Link
              to="/b"
              data-testid="to-b"
              preload="intent"
              onPointerEnter={() => enter('b')}
            >
              intent
            </Link>
            <Link
              to="/c"
              data-testid="to-c"
              preload={plan}
              onPointerEnter={() => enter('c')}
            >
              idle + hover
            </Link>
            <Link
              to="/d"
              data-testid="to-d"
              preload={plan}
              onPointerEnter={() => enter('d')}
            >
              idle + hover fast
            </Link>
          </>
        )}
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
