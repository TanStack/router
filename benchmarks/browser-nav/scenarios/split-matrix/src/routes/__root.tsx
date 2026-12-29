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
        <Link to="/c" data-testid="to-c">
          component
        </Link>
        <Link to="/l" data-testid="to-l">
          loader
        </Link>
        <Link to="/s/$id" params={{ id: '1' }} data-testid="to-s-1">
          separate 1
        </Link>
        <Link to="/s/$id" params={{ id: '2' }} data-testid="to-s-2">
          separate 2
        </Link>
        <Link to="/t" data-testid="to-t">
          together
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
