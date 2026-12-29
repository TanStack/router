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
        <Link to="/a" preload={false} data-testid="to-a">
          no preload
        </Link>
        <Link to="/b" preload="intent" data-testid="to-b">
          intent b
        </Link>
        <Link to="/c" preload="intent" data-testid="to-c">
          intent c
        </Link>
        <Link to="/d" preload="intent" data-testid="to-d">
          intent d
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
