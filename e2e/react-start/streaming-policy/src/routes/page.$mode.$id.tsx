import { Await, createFileRoute, defer, redirect } from '@tanstack/react-router'
import { loadDeferred, record } from '../gates'

export const Route = createFileRoute('/page/$mode/$id')({
  loader: ({ params: { mode, id } }) => {
    if (mode === 'redirect') {
      throw redirect({ to: '/' })
    }
    return {
      id,
      streaming: mode === 'auto' ? undefined : { render: mode === 'stream' },
      deferred:
        mode === 'reject'
          ? defer(Promise.reject<string>(new Error('Early deferred rejection')))
          : loadDeferred(id),
    }
  },
  head: ({ params }) => {
    record(params.id, 'head')
    return {}
  },
  component: Page,
  errorComponent: ({ error }) => (
    <p data-testid="error">
      {error instanceof Error ? error.message : String(error)}
    </p>
  ),
})

function Page() {
  const { id, deferred } = Route.useLoaderData()
  return (
    <main>
      <h1 data-testid="shell">{id}</h1>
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
