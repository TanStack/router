import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import {
  BaseRootRoute,
  BaseRoute,
  createControlledPromise,
  redirect,
} from '../src'
import { createTestRouter } from './routerTestUtils'

afterEach(() => {
  vi.useRealTimers()
})

// More turns than any wait of a load needs to notice that it is over.
const turns = Array.from({ length: 25 }, (_, index) => index)

async function pass(count: number) {
  for (let turn = 0; turn < count; turn++) {
    await Promise.resolve()
  }
}

const settleTimers = () => new Promise((resolve) => setTimeout(resolve, 0))

type Work = () => unknown

function setup(work: { beforeLoad?: Work; loader?: Work; head?: Work }) {
  const login = vi.fn()
  const root = new BaseRootRoute({})
  const home = new BaseRoute({ getParentRoute: () => root, path: '/' })
  const page = new BaseRoute({
    getParentRoute: () => root,
    path: '/page',
    staleTime: Infinity,
    ...(work as {}),
  })
  const other = new BaseRoute({
    getParentRoute: () => root,
    path: '/other',
    loader: () => 'other',
  })
  const loginRoute = new BaseRoute({
    getParentRoute: () => root,
    path: '/login',
    beforeLoad: login,
  })
  const router = createTestRouter({
    routeTree: root.addChildren([home, page, other, loginRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return { router, login, page, other }
}

/** The last navigation wins, no matter what the replaced load receives. */
async function expectOther(
  { router, login, other }: ReturnType<typeof setup>,
  navigations: Array<Promise<void>>,
) {
  const followed = login.mock.calls.length
  navigations.push(router.navigate({ to: '/other' }))
  await Promise.all(navigations)
  await settleTimers()
  expect(login).toHaveBeenCalledTimes(followed)
  expect(router.state).toMatchObject({
    status: 'idle',
    location: { pathname: '/other' },
    resolvedLocation: { pathname: '/other' },
  })
  expect(router.state.matches.at(-1)).toMatchObject({
    routeId: other.id,
    status: 'success',
    loaderData: 'other',
    isFetching: false,
  })
}

describe('a navigation that starts while the previous load finishes', () => {
  const outcomes: Array<[name: string, finish: Work]> = [
    ['succeeds', () => ({ ready: true })],
    [
      'fails',
      () => {
        throw new Error('failed')
      },
    ],
    [
      'redirects',
      () => {
        throw redirect({ to: '/login' })
      },
    ],
  ]

  describe.each(outcomes)('and its work %s', (_name, finish) => {
    test.each(['beforeLoad', 'loader', 'head'] as const)(
      'wins over %s',
      async (kind) => {
        for (const count of turns) {
          const gate = createControlledPromise<void>()
          const started = vi.fn()
          const context = setup({
            [kind]: () => {
              started()
              return gate.then(finish)
            },
          })
          await context.router.load()
          const first = context.router.navigate({ to: '/page' })
          await vi.waitFor(() => expect(started).toHaveBeenCalledOnce())

          gate.resolve()
          await pass(count)
          await expectOther(context, [first])
        }
      },
    )

    test('wins over a background refresh', async () => {
      for (const count of turns) {
        const gate = createControlledPromise<void>()
        const loader = vi
          .fn()
          .mockReturnValueOnce('first')
          .mockImplementationOnce(() => gate.then(finish))
        const context = setup({ loader })
        await context.router.navigate({ to: '/page' })
        await context.router.invalidate()
        await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2))

        gate.resolve()
        await pass(count)
        await expectOther(context, [])
      }
    })
  })

  test('does not keep data from before an invalidation', async () => {
    for (const count of turns) {
      const gate = createControlledPromise<string>()
      const loader = vi.fn().mockReturnValueOnce(gate).mockReturnValue('new')
      const { router } = setup({ loader })
      await router.load()
      void router.navigate({ to: '/page' })
      await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce())

      gate.resolve('old')
      await pass(count)
      void router.invalidate()
      await router.navigate({ to: '/' })
      await router.navigate({ to: '/page' })
      await vi.waitFor(() =>
        expect(router.state.matches.at(-1)?.loaderData).toBe('new'),
      )
    }
  })
})
