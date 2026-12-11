import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { getSecretFn, getUserFn, logoutFn } from '../auth'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/account')({
  beforeLoad: async () => {
    const user = await getUserFn()
    if (!user) {
      throw redirect({ to: '/login' })
    }
    return { user }
  },
  loader: async ({ context }) => ({
    user: context.user,
    secret: await getSecretFn(),
  }),
  component: Account,
})

function Account() {
  const router = useRouter()
  const { user, secret } = Route.useLoaderData()
  useTrack('account')
  return (
    <section data-testid="account-view" data-user={user}>
      <h1>Account of {user}</h1>
      <p data-testid="account-secret">{secret}</p>
      <input aria-label="Account note" />
      <button
        onClick={async () => {
          await logoutFn()
          router.clearCache()
          await router.navigate({ to: '/login' })
        }}
      >
        Log out (clearCache)
      </button>
    </section>
  )
}
