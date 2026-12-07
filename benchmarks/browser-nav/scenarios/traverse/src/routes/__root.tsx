import {
  Link,
  Outlet,
  createRootRoute,
  useRouter,
} from '@tanstack/react-router'

export const Route = createRootRoute({ component: Root })

function Root() {
  const router = useRouter()
  return (
    <>
      <nav>
        <Link to="/prime" data-testid="to-prime">
          prime
        </Link>
        <Link to="/n" data-testid="to-n">
          none
        </Link>
        <Link to="/a" data-testid="to-a">
          a
        </Link>
        <a
          href="#back"
          data-testid="back"
          onClick={(event) => {
            event.preventDefault()
            router.history.back()
          }}
        >
          back
        </a>
        <a
          href="#forward"
          data-testid="forward"
          onClick={(event) => {
            event.preventDefault()
            router.history.forward()
          }}
        >
          forward
        </a>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
