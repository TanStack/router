import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import { Link, activeLink } from '@tanstack/react-router/future'
import { focus, preloadPlan } from '@tanstack/react-router/triggers'

const page = activeLink({ exact: true })
const section = activeLink({
  exact: true,
  includeHash: true,
  ariaCurrent: 'location',
})
const product = preloadPlan({ data: focus() })

export const Route = createRootRoute({
  component: Root,
})

function Root() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <nav>
          <Link to="/products" active={page}>
            Catalog
          </Link>
          <Link to="/products" hash="featured" active={section}>
            {({ isActive }) => (isActive ? 'Featured (current)' : 'Featured')}
          </Link>
          <Link
            to="/products/$id"
            params={{ id: '42' }}
            active={page}
            preload={product}
          >
            Product 42
          </Link>
        </nav>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
