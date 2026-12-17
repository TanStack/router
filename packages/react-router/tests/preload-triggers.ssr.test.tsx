import { renderToString } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import {
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '../src'
import { Link, activeLink } from '../src/future'
import { createTrigger, preloadPlan } from '../src/triggers'
import type { ComponentPropsWithRef } from 'react'

test('server preparation reuses an inert plan without reading its triggers', () => {
  vi.stubGlobal('window', undefined)
  try {
    const plan = preloadPlan({
      get code(): never {
        throw new Error('client-only trigger')
      },
    })
    expect(plan).toBe(preloadPlan({}))
  } finally {
    vi.unstubAllGlobals()
  }
})

test('SSR renders an active Link without binding its preload plan', async () => {
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/products/$id' }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/products/1'] }),
    isServer: true,
  })
  const setup = vi.fn<() => void>()
  function Anchor(props: ComponentPropsWithRef<'a'>) {
    return <a {...props} />
  }
  const trigger = createTrigger(setup)()
  const plan = preloadPlan({ code: trigger, data: trigger })
  try {
    await router.load()
    const container = document.createElement('div')
    container.innerHTML = renderToString(
      <RouterContextProvider router={router}>
        <Link
          as={Anchor}
          to="/products/$id"
          params={{ id: '1' }}
          active={activeLink({ exact: true })}
          preload={plan}
        >
          Product
        </Link>
      </RouterContextProvider>,
    )
    const link = container.querySelector('a')
    expect(link).toHaveAttribute('href', '/products/1')
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(link).toHaveTextContent('Product')
    expect(link).not.toHaveAttribute('preload')
    expect(setup).not.toHaveBeenCalled()
  } finally {
    router.history.destroy()
  }
})
