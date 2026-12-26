import { beforeAll, expect, test, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { TanStackRouterDevtoolsPanelCore } from '../src/TanStackRouterDevtoolsPanelCore'

beforeAll(async () => {
  await import('../src/BaseTanStackRouterDevtoolsPanel')
}, 30_000)

test.each(['loader', 'beforeLoad'])(
  'a root that shows the failed %s of a layout is active, not pending',
  async (hook) => {
    const root = new BaseRootRoute({ errorComponent: () => null })
    const layout = new BaseRoute({
      getParentRoute: () => root,
      id: 'layout',
      [hook]: () => {
        throw new Error('offline')
      },
    })
    const page = new BaseRoute({
      getParentRoute: () => layout,
      path: '/',
      loader: () => 'page',
    })
    const router = new RouterCore(
      {
        routeTree: root.addChildren([layout.addChildren([page])]),
        isServer: false,
      },
      () => ({
        createMutableStore: createNonReactiveMutableStore,
        createReadonlyStore: createNonReactiveReadonlyStore,
        batch: (fn) => fn(),
      }),
    )
    await router.load()
    expect(router.state.matches[0]!.error).toEqual(new Error('offline'))

    const panel = new TanStackRouterDevtoolsPanelCore({
      router,
      routerState: router.state,
    })
    const container = document.createElement('div')
    document.body.append(container)
    panel.mount(container)
    const find = (selector: string) =>
      vi.waitFor(() => {
        const element = container.querySelector<HTMLElement>(selector)
        expect(element).not.toBeNull()
        return element!
      })
    try {
      ;(await find('[aria-label="Open match details for __root__"]')).click()
      const details = await find('.tsrd-match-details')
      expect(details.textContent).toContain('State:Active')
    } finally {
      panel.unmount()
      router.history.destroy()
      container.remove()
      window.localStorage.clear()
    }
  },
  30_000,
)
