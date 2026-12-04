import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'

afterEach(() => {
  cleanup()
})

function findFiberByName(root: any, name: string): any {
  const stack = [root]
  while (stack.length > 0) {
    const node = stack.pop()
    if (!node) continue
    if (typeof node.type === 'function' && node.type.name === name) {
      return node
    }
    if (node.sibling) stack.push(node.sibling)
    if (node.child) stack.push(node.child)
  }
  return null
}

function countPendingHookUpdates(matchesFiber: any): number {
  let count = 0
  let hook = matchesFiber?.memoizedState
  while (hook) {
    const pending = hook.queue?.pending
    if (pending) {
      let node = pending.next
      do {
        count++
        node = node.next
      } while (node && node !== pending.next)
    }
    hook = hook.next
  }
  return count
}

describe('Transitioner Matches update queue', () => {
  it('does not accumulate pending update nodes across repeated navigations', async () => {
    const rootRoute = createRootRoute({ component: () => <Outlet /> })
    const listRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/list',
      component: () => <div>List</div>,
    })
    const detailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/detail',
      component: () => <div>Detail</div>,
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([listRoute, detailRoute]),
      history: createMemoryHistory({ initialEntries: ['/list'] }),
    })

    const { container } = render(<RouterProvider router={router} />)
    expect(await screen.findByText('List')).toBeInTheDocument()
    await waitFor(() => expect(router.state.status).toBe('idle'))

    for (let i = 0; i < 20; i++) {
      await act(async () => {
        await router.navigate({ to: '/detail' })
      })
      await act(async () => {
        await router.navigate({ to: '/list' })
      })
    }

    expect(screen.getByText('List')).toBeInTheDocument()

    const containerKey = Object.keys(container).find((k) =>
      k.startsWith('__reactContainer$'),
    )
    expect(containerKey).toBeDefined()
    const rootFiber = (container as any)[containerKey!].stateNode.current
    const matchesFiber = findFiberByName(rootFiber, 'Matches')
    expect(matchesFiber).not.toBeNull()

    expect(countPendingHookUpdates(matchesFiber)).toBe(0)
  })
})
