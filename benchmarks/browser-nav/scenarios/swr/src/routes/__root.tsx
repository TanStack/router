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
        <Link to="/f" data-testid="to-f">
          fetch
        </Link>
        <Link to="/fs" data-testid="to-fs">
          fetch split
        </Link>
        <Link to="/blk" data-testid="to-blk">
          blocking
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
