import { Link, Outlet, createRootRoute } from '@tanstack/react-router'

export const Route = createRootRoute({ component: Root })

const items = Array.from({ length: 500 }, (_, i) => i)

function Root() {
  return (
    <>
      <nav>
        <Link to="/prime" data-testid="to-prime">
          prime
        </Link>
        <Link to="/list-a" data-testid="to-a">
          list a
        </Link>
        <Link to="/list-b" data-testid="to-b">
          list b
        </Link>
      </nav>
      <main>
        <Outlet />
        <div className="links">
          {items.map((i) => (
            <Link
              key={i}
              to={i % 2 ? '/list-a' : '/list-b'}
              hash={`item-${i}`}
              activeProps={{ className: 'active' }}
            >
              {i}
            </Link>
          ))}
        </div>
      </main>
    </>
  )
}
