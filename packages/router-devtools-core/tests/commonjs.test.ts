import { createRequire } from 'node:module'
import {
  BaseRootRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { expect, test, vi } from 'vitest'
import type * as Devtools from '../src'

test('renders from the CommonJS build', async () => {
  const { TanStackRouterDevtoolsPanelCore } = createRequire(import.meta.url)(
    '@tanstack/router-devtools-core',
  ) as typeof Devtools
  const router = new RouterCore(
    { routeTree: new BaseRootRoute({}), isServer: false },
    () => ({
      createMutableStore: createNonReactiveMutableStore,
      createReadonlyStore: createNonReactiveReadonlyStore,
      batch: (fn) => fn(),
    }),
  )
  const panel = new TanStackRouterDevtoolsPanelCore({
    router,
    routerState: router.state,
  })
  const container = document.createElement('div')
  document.body.append(container)
  panel.mount(container)

  try {
    await vi.waitFor(() => {
      expect(container.textContent).toContain('Pathname')
    })
  } finally {
    panel.unmount()
    container.remove()
  }
}, 30_000)
