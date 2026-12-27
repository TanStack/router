import { Link, Outlet, createRootRoute } from '@tanstack/react-router'

export const Route = createRootRoute({ component: Root })

function Root() {
  return (
    <>
      <nav>
        <Link to="/prime" data-testid="to-prime">
          prime
        </Link>
        <Link to="/n" data-testid="to-n">
          none
        </Link>
        <Link to="/slow" data-testid="to-slow">
          slow
        </Link>
        <Link to="/b" data-testid="to-b">
          b
        </Link>
        <Link to="/c" data-testid="to-c">
          c
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
