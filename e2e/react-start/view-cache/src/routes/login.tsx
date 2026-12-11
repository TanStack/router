import { createFileRoute, useRouter } from '@tanstack/react-router'
import { loginFn } from '../auth'

export const Route = createFileRoute('/login')({ component: Login })

function Login() {
  const router = useRouter()
  return (
    <section data-testid="login">
      <h1>Login</h1>
      {['alice', 'bob'].map((user) => (
        <button
          key={user}
          onClick={async () => {
            await loginFn({ data: user })
            await router.navigate({ to: '/account' })
          }}
        >
          Log in as {user}
        </button>
      ))}
    </section>
  )
}
