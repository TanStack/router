import { afterEach, expect, test } from 'vitest'
import * as Vue from 'vue'
import { cleanup, render, screen, waitFor } from '@testing-library/vue'
import { createMemoryHistory } from '@tanstack/history'
import {
  MatchRoute,
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  useMatchRoute,
} from '../src'

afterEach(() => cleanup())

function setup(caseSensitive: boolean, matchRouteCaseSensitive?: boolean) {
  const Layout = Vue.defineComponent({
    setup() {
      const matchRoute = useMatchRoute()
      const hook = matchRoute({ to: '/About' })
      return () => (
        <div>
          <span data-testid="hook">{String(Boolean(hook.value))}</span>
          <MatchRoute
            to="/About"
            {...(matchRouteCaseSensitive === undefined
              ? {}
              : { caseSensitive: matchRouteCaseSensitive })}
          >
            {{ default: () => <span data-testid="component">matched</span> }}
          </MatchRoute>
          <Outlet />
        </div>
      )
    },
  })
  const root = createRootRoute({ component: Layout })
  const about = createRoute({ getParentRoute: () => root, path: '/About' })
  const router = createRouter({
    routeTree: root.addChildren([about]),
    history: createMemoryHistory({ initialEntries: ['/about'] }),
    caseSensitive,
  })
  render(<RouterProvider router={router} />)
}

test('useMatchRoute and MatchRoute follow the router caseSensitive option', async () => {
  setup(true)
  await waitFor(() => expect(screen.getByTestId('hook')).toBeInTheDocument())
  expect(screen.getByTestId('hook')).toHaveTextContent('false')
  expect(screen.queryByTestId('component')).not.toBeInTheDocument()
})

test('MatchRoute matches a different casing when the router is not case sensitive', async () => {
  setup(false)
  await waitFor(() => expect(screen.getByTestId('hook')).toBeInTheDocument())
  expect(screen.getByTestId('hook')).toHaveTextContent('true')
  expect(screen.getByTestId('component')).toBeInTheDocument()
})

test('the caseSensitive prop of MatchRoute wins over the router option', async () => {
  setup(true, false)
  await waitFor(() => expect(screen.getByTestId('hook')).toBeInTheDocument())
  expect(screen.getByTestId('component')).toBeInTheDocument()
})
