import {
  Link,
  Outlet,
  createRootRouteWithContext,
  useRouter,
} from '@tanstack/react-router'
import { auth } from '../api'
import { Hud } from '../Hud'
import { NavMarker, ReadyMarker } from '../telemetry'
import type { QueryClient } from '@tanstack/react-query'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  { component: RootComponent },
)

function RootComponent() {
  const router = useRouter()
  return (
    <div className="layout">
      <nav className="sidebar" aria-label="Main">
        <Link to="/">Home</Link>
        <h2>Layout reuse</h2>
        <Link to="/foo/bar">/foo/bar</Link>
        <Link to="/xyz">/xyz</Link>
        <Link to="/foo/asdf">/foo/asdf</Link>
        <h2>Params &amp; search</h2>
        <Link to="/users/$userId" params={{ userId: '1' }}>
          User 1
        </Link>
        <Link to="/users/$userId" params={{ userId: '2' }}>
          User 2
        </Link>
        <h2>Revisit</h2>
        <Link to="/users/$userId" params={{ userId: '1' }} viewCache="fresh">
          User 1 (fresh)
        </Link>
        <Link to="/users/$userId" params={{ userId: '1' }} viewCache="reuse">
          User 1 (reuse)
        </Link>
        <h2>Benchmark</h2>
        <Link to="/heavy" search={{ nodes: 500 }}>
          Heavy 500
        </Link>
        <Link to="/heavy" search={{ nodes: 1500 }}>
          Heavy 1500
        </Link>
        <Link to="/heavy" search={{ nodes: 5000 }}>
          Heavy 5000
        </Link>
        {/* Prerenders on hover, so its Suspense query starts early. */}
        <Link to="/expensive" preload={{ prerender: 'intent' }}>
          Dashboard
        </Link>
        <h2>Per-route overrides</h2>
        <Link to="/checkout">Checkout (viewCache: false)</Link>
        <Link to="/editor/$docId" params={{ docId: '1' }}>
          Editor 1
        </Link>
        <Link
          to="/editor/$docId"
          params={{ docId: '2' }}
          search={{ ephemeral: true }}
        >
          Editor 2 (ephemeral)
        </Link>
        <Link to="/heavy-prerender">Heavy prerender</Link>
        <Link to="/no-prerender">No prerender</Link>
        <h2>Blockers &amp; redirects</h2>
        <Link to="/guarded">Guarded form</Link>
        <Link to="/redirect">Redirect to /xyz</Link>
        <Link to="/xyz" ignoreBlocker>
          /xyz (ignoreBlocker)
        </Link>
        <h2>Preloading</h2>
        <Link to="/preload">Preload matrix</Link>
        <h2>Data</h2>
        <Link to="/query">TanStack Query</Link>
        <Link to="/docs/$page" params={{ page: 'a' }}>
          Docs A
        </Link>
        <h2>Auth</h2>
        <Link to="/account">Account</Link>
        <button
          onClick={() => {
            auth.user = null
            router.invalidate()
          }}
        >
          Expire session (invalidate)
        </button>
      </nav>
      <main>
        <Outlet />
      </main>
      <Hud />
      <NavMarker />
      <ReadyMarker />
    </div>
  )
}
