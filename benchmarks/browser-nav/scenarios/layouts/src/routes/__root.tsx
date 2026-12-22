import {
  HeadContent,
  Link,
  Outlet,
  createRootRoute,
} from '@tanstack/react-router'

export const Route = createRootRoute({
  beforeLoad: () => ({ signedIn: true }),
  shellComponent: ({ children }) => (
    <>
      <HeadContent />
      <nav>
        <Link to="/prime" data-testid="to-prime">
          Prime
        </Link>
        <Link to="/repo/issues" data-testid="list">
          Issues
        </Link>
        <Link to="/repo/issues/$id" params={{ id: '1' }} data-testid="detail">
          Issue 1
        </Link>
      </nav>
      <main>{children}</main>
    </>
  ),
  component: Outlet,
})
