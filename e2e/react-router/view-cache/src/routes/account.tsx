import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { auth } from '../api'
import { Counter } from '../components'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/account')({
  beforeLoad: () => {
    if (!auth.user) {
      throw redirect({ to: '/login' })
    }
  },
  loader: () => ({ user: auth.user!, secret: `secret of ${auth.user}` }),
  component: Account,
})

function Account() {
  const router = useRouter()
  const { user, secret } = Route.useLoaderData()
  const mountNo = useTrack('account')
  return (
    <section data-testid="account-view" data-user={user}>
      <h1>
        Account of {user} (mount #{mountNo})
      </h1>
      <p data-testid="account-secret">{secret}</p>
      <input aria-label="Account note" />
      <Counter testId="account-counter" />
      <p>
        <button
          onClick={async () => {
            auth.user = null
            router.clearCache()
            await router.navigate({ to: '/login' })
          }}
        >
          Log out (clearCache)
        </button>{' '}
        <button
          onClick={() => {
            auth.user = null
            router.invalidate()
          }}
        >
          Expire session here (invalidate)
        </button>
      </p>
    </section>
  )
}
