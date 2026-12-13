import {
  Link,
  Outlet,
  createRootRoute,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'

export const Route = createRootRoute({ component: Root })

function Root() {
  const router = useRouter()
  const navigate = useNavigate()
  return (
    <>
      <nav>
        <Link to="/prime" data-testid="to-prime">
          prime
        </Link>
        <Link to="/n" data-testid="to-n">
          link
        </Link>
        <button
          type="button"
          data-testid="navigate"
          onClick={() => void router.navigate({ to: '/t1' })}
        >
          router.navigate()
        </button>
        <Link to="/rb" data-testid="to-rb">
          redirect in beforeLoad
        </Link>
        <Link to="/rl" data-testid="to-rl">
          redirect in loader
        </Link>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const q = String(new FormData(event.currentTarget).get('q'))
            void navigate({ to: '/t4', search: { q } })
          }}
        >
          <input name="q" defaultValue="router" />
          <button type="submit" data-testid="submit">
            search
          </button>
        </form>
      </nav>
      <main>
        <Outlet />
      </main>
    </>
  )
}
