import { RouterProvider, createRouter } from '@tanstack/react-router'
import { createRoot } from 'react-dom/client'
import { defaultPreloadPlan } from '../../../../react/linkVariants'
import { resetLinksVisible } from './linkList'
import { routeTree } from './routeTree.gen'
import type { RouterHistory } from '@tanstack/history'
import type { LinkMountPreload } from '../../shared'

export { selectLinks } from '../../../../react/linkVariants'
export { setLinksVisible } from './linkList'

export function createTestRouter(
  history: RouterHistory,
  preload: LinkMountPreload = 'default',
) {
  return createRouter({
    routeTree,
    history,
    defaultPreload: preload === 'intent' ? 'intent' : undefined,
    defaultPreloadPlan,
    scrollRestoration: true,
    // Key the scroll-restoration cache by pathname instead of the default
    // random per-entry location key, so the cache stays bounded.
    getScrollRestorationKey: (location) => location.pathname,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createTestRouter>
  }
}

function mount(
  container: HTMLElement,
  history: RouterHistory,
  preload: LinkMountPreload,
) {
  resetLinksVisible()
  const router = createTestRouter(history, preload)

  const reactRoot = createRoot(container)
  reactRoot.render(<RouterProvider router={router} />)

  return {
    router,
    unmount() {
      reactRoot.unmount()
    },
  }
}

export function mountTestApp(container: HTMLElement, history: RouterHistory) {
  return mount(container, history, 'default')
}

export function mountIntentTestApp(
  container: HTMLElement,
  history: RouterHistory,
) {
  return mount(container, history, 'intent')
}
