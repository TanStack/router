import {
  Await,
  ClientOnly,
  createFileRoute,
  redirect,
} from '@tanstack/react-router'
import { loadDeferred, record } from '../gates'

export const Route = createFileRoute('/page/$mode/$id')({
  loader: ({ params: { mode, id } }) => {
    if (mode === 'redirect') {
      throw redirect({ to: '/' })
    }
    return {
      id,
      streaming: mode === 'auto' ? undefined : { render: mode === 'stream' },
      deferred: loadDeferred(id),
    }
  },
  head: ({ params }) => {
    record(params.id, 'head')
    return {}
  },
  component: Page,
})

function Page() {
  const { id, deferred } = Route.useLoaderData()
  return (
    <main>
      <h1 data-testid="shell">{id}</h1>
      <ClientOnly>
        <span data-testid="route-hydrated" hidden />
      </ClientOnly>
      <Await promise={deferred} fallback={<Fallback id={id} />}>
        {(value) => <p data-testid="resolved">{value}</p>}
      </Await>
    </main>
  )
}

function Fallback({ id }: { id: string }) {
  record(id, 'suspended')
  return <p data-testid="fallback">Loading</p>
}
