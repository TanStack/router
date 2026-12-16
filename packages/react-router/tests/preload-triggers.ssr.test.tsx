import { renderToString } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import {
  Link,
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { createTrigger } from '../src/triggers'

test('SSR renders an active Link without resolving or binding its preload plan', async () => {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/products/$id' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/products/1'] }),
    isServer: true,
  })
  const setup = vi.fn<() => void>()
  const trigger = createTrigger(setup)()
  const read = vi.fn(() => trigger)
  const plan = {
    get code() {
      return read()
    },
    data: trigger,
  }
  try {
    await router.load()
    const container = document.createElement('div')
    container.innerHTML = renderToString(
      <RouterContextProvider router={router}>
        <Link to="/products/$id" params={{ id: '1' }} preload={plan}>
          Product
        </Link>
      </RouterContextProvider>,
    )
    const link = container.querySelector('a')
    expect(link).toHaveAttribute('href', '/products/1')
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(link).toHaveTextContent('Product')
    expect(link).not.toHaveAttribute('preload')
    expect(read).not.toHaveBeenCalled()
    expect(setup).not.toHaveBeenCalled()
  } finally {
    router.history.destroy()
  }
})
