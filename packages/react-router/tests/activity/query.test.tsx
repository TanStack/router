import * as React from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
} from '@tanstack/react-query'
import { createMemoryHistory } from '@tanstack/history'
import {
  Outlet,
  RouterProvider,
  createControlledPromise,
  createRootRoute,
  createRoute,
  createRouter,
} from '../../src'
import { createActivityOutlet } from '../../src/activity'
import type { ControlledPromise } from '../../src'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** `searchOnly` keeps `id` out of the loader deps, so an `id` change keeps the match. */
function setup(gcTime = 0, searchOnly = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime, retry: false, staleTime: Infinity } },
  })
  const fetches: Array<string> = []
  const renders: Array<unknown> = []
  const gates = new Map<string, ControlledPromise<string>>()
  const queryOptions = (id: string) => ({
    queryKey: ['item', id],
    queryFn: () => {
      fetches.push(id)
      return gates.get(id) ?? Promise.resolve(`item-${id}-${fetches.length}`)
    },
  })

  const rootRoute = createRootRoute({ component: () => <Outlet /> })
  const itemRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/item',
    validateSearch: (search: Record<string, unknown>) => ({
      id: (search.id as string | undefined) ?? '1',
      poll: search.poll === true,
    }),
    loaderDeps: ({ search }) => ({ id: searchOnly ? '1' : search.id }),
    loader: ({ deps }) => queryClient.ensureQueryData(queryOptions(deps.id)),
    component: function Item() {
      const { id, poll } = itemRoute.useSearch()
      const query = useQuery({
        ...queryOptions(id),
        refetchInterval: poll ? 10 : false,
      })
      const mutation = useMutation({
        mutationFn: () => gates.get('mutation')!,
      })
      renders.push([id, query.data])
      return (
        <div>
          <span>{`data=${query.data} fetching=${query.isFetching}`}</span>
          <button onClick={() => mutation.mutate()}>mutate</button>
          <span>{`mutation=${mutation.status}:${mutation.data}`}</span>
        </div>
      )
    },
  })
  const otherRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/other',
    component: () => <div>other</div>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([itemRoute, otherRoute]),
    history: createMemoryHistory({ initialEntries: ['/item'] }),
    outlet: createActivityOutlet(),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  const go = (to: string, search?: object) =>
    act(() => router.navigate({ to, search } as any))
  const observers = (id: string) =>
    queryClient.getQueryCache().find({ queryKey: ['item', id] })?.observers
      .length
  return { queryClient, router, fetches, renders, gates, go, observers }
}

test('gcTime 0: hidden observers unsubscribe and the reveal reads fresh data', async () => {
  const app = setup()
  expect(await screen.findByText('data=item-1-1 fetching=false')).toBeVisible()
  await app.go('/other')
  expect(app.observers('1')).toBe(0)
  // gcTime 0 collects the unobserved query while its UI is hidden.
  await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  expect(app.observers('1')).toBeUndefined()

  app.renders.length = 0
  await app.go('/item')
  expect(
    await screen.findByText(/^data=item-1-2 fetching=false$/),
  ).toBeVisible()
  expect(app.observers('1')).toBe(1)
  expect(app.renders).not.toContainEqual(['1', undefined])
})

test('a hidden refetchInterval stops and resumes on reveal', async () => {
  const app = setup(Infinity)
  await app.go('/item', { poll: true })
  await act(() => new Promise((resolve) => setTimeout(resolve, 35)))
  expect(app.fetches.length).toBeGreaterThan(2)
  await app.go('/other')
  const hidden = app.fetches.length
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
  expect(app.fetches.length).toBe(hidden)
  await app.go('/item', { poll: true })
  await act(() => new Promise((resolve) => setTimeout(resolve, 35)))
  expect(app.fetches.length).toBeGreaterThan(hidden)
})

test('a query key changed while hidden reveals the new key only', async () => {
  const app = setup(Infinity, true)
  expect(await screen.findByText(/^data=item-1-1/)).toBeVisible()
  const node = screen.getByText(/^data=item-1-1/)
  await app.go('/other')
  app.renders.length = 0
  await app.go('/item', { id: '2' })
  expect(
    await screen.findByText(/^data=item-2-2 fetching=false$/),
  ).toBeVisible()
  expect(screen.getByText(/^data=item-2-2/)).toBe(node)
  expect(app.renders.every(([id]: any) => id === '2')).toBe(true)
  expect(app.observers('1')).toBe(0)
  expect(app.observers('2')).toBe(1)
})

test('a mutation settling while hidden shows its result on reveal', async () => {
  const app = setup(Infinity)
  app.gates.set('mutation', createControlledPromise())
  fireEvent.click(await screen.findByText('mutate'))
  expect(await screen.findByText('mutation=pending:undefined')).toBeVisible()
  await app.go('/other')
  await act(async () => {
    const gate = app.gates.get('mutation')!
    gate.resolve('done')
    await gate
  })
  await app.go('/item')
  expect(await screen.findByText('mutation=success:done')).toBeVisible()
})

test('a refetch settling while hidden shows its result on reveal', async () => {
  const app = setup(Infinity)
  expect(await screen.findByText(/^data=item-1-1/)).toBeVisible()
  const gate = createControlledPromise<string>()
  app.gates.set('1', gate)
  act(() => {
    void app.queryClient.refetchQueries({ queryKey: ['item', '1'] })
  })
  expect(await screen.findByText('data=item-1-1 fetching=true')).toBeVisible()
  await app.go('/other')
  await act(async () => {
    gate.resolve('refetched')
    await gate
  })
  app.gates.delete('1')
  await app.go('/item')
  expect(await screen.findByText('data=refetched fetching=false')).toBeVisible()
})

test('the router re-renders nothing of a hidden query route', async () => {
  const app = setup(Infinity)
  expect(await screen.findByText(/^data=item-1-1/)).toBeVisible()
  await app.go('/other')
  app.renders.length = 0
  await act(() => app.queryClient.invalidateQueries())
  expect(app.renders).toEqual([])
  expect(React.version.startsWith('19.')).toBe(true)
})
