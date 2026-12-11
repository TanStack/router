import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { auth } from '../api'

export const Route = createFileRoute('/login')({ component: Login })

function Login() {
  const navigate = useNavigate()
  return (
    <section data-testid="login">
      <h1>Login</h1>
      {['alice', 'bob'].map((user) => (
        <button
          key={user}
          onClick={() => {
            auth.user = user
            navigate({ to: '/account' })
          }}
        >
          Log in as {user}
        </button>
      ))}
    </section>
  )
}
