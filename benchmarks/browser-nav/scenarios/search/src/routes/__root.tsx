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
        <Link to="/v" search={{ x: 0 }} data-testid="to-v">
          no loader
        </Link>
        <Link to="/v" search={{ x: 1 }} data-testid="to-v-search">
          no loader: search
        </Link>
        <Link to="/v" search={{ x: 1 }} hash="h" data-testid="to-v-hash">
          no loader: hash
        </Link>
        <Link to="/s" search={{ a: 0, b: 0 }} data-testid="to-s">
          loaderDeps
        </Link>
        <Link to="/s" search={{ a: 1, b: 0 }} data-testid="to-s-deps">
          loaderDeps: a
        </Link>
        <Link to="/s" search={{ a: 1, b: 1 }} data-testid="to-s-other">
          loaderDeps: b
        </Link>
        <Link to="/s" search={{ a: 1, b: 1 }} hash="h" data-testid="to-s-hash">
          loaderDeps: hash
        </Link>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
