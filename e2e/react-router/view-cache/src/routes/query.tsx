import { z } from 'zod'
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { server, sleep } from '../api'
import { count, useTrack } from '../telemetry'

const todoQuery = (id: string) =>
  queryOptions({
    queryKey: ['todo', id],
    queryFn: async () => {
      count(`fetch:todo:${id}`)
      await sleep(30)
      return { id, version: server.version }
    },
    // Hidden views unsubscribe their observers, so the query is collected.
    gcTime: 0,
  })

export const Route = createFileRoute('/query')({
  validateSearch: z.object({ id: z.coerce.string().default('1') }),
  loaderDeps: ({ search }) => ({ id: search.id }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(todoQuery(deps.id)),
  component: QueryPage,
})

function QueryPage() {
  const { id } = Route.useSearch()
  const queryClient = useQueryClient()
  const { data, isFetching } = useQuery(todoQuery(id))
  const mountNo = useTrack('query')
  const mutation = useMutation({
    mutationFn: async () => {
      await sleep(400)
      server.version++
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['todo'] }),
  })

  return (
    <section
      data-testid="query-view"
      data-id={id}
      data-loaded={data ? `${data.id}|v${data.version}` : 'loading'}
    >
      <h1>TanStack Query (mount #{mountNo})</h1>
      <p data-testid="todo">
        {data ? `todo ${data.id} v${data.version}` : 'loading…'}
        {isFetching ? ' (fetching)' : ''}
      </p>
      <button onClick={() => server.version++}>Bump server version</button>{' '}
      <button onClick={() => mutation.mutate()}>Save (400 ms mutation)</button>{' '}
      <span data-testid="mutation-status">{mutation.status}</span>
    </section>
  )
}
