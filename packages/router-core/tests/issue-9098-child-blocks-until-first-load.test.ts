import { expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

test('a child whose first loader failed is not rendered until its loader finishes after a retry', async () => {
  let fail = true
  let releaseChild!: () => void
  let childGate: Promise<void> | undefined

  const rootRoute = new BaseRootRoute({})
  const parentRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/parent',
    loader: () => {
      if (fail) {
        throw new Error('parent failed')
      }
      return { parent: true }
    },
  })
  const childRoute = new BaseRoute({
    getParentRoute: () => parentRoute,
    path: '/',
    loader: async () => {
      if (fail) {
        throw new Error('child failed')
      }
      await childGate
      return { items: ['a', 'b'] }
    },
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([parentRoute.addChildren([childRoute])]),
    history: createMemoryHistory({ initialEntries: ['/parent'] }),
  })

  await router.load()
  expect(
    router.state.matches.find((m) => m.routeId === parentRoute.id),
  ).toMatchObject({
    status: 'error',
    error: new Error('parent failed'),
  })

  fail = false
  childGate = new Promise<void>((resolve) => {
    releaseChild = resolve
  })
  const invalidating = router.invalidate()
  await new Promise((resolve) => setTimeout(resolve, 0))

  expect(
    router.state.matches.find((m) => m.routeId === parentRoute.id)?.status,
  ).toBe('error')

  releaseChild()
  await invalidating

  expect(
    router.state.matches.find((m) => m.routeId === childRoute.id),
  ).toMatchObject({
    status: 'success',
    loaderData: { items: ['a', 'b'] },
  })
})
