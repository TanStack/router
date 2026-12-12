import { createRouter } from '@tanstack/react-router'
import {
  viewCachePrerender,
  createViewCacheOutlet,
} from '@tanstack/react-router/view-cache'
import { routeTree } from './routeTree.gen'

export const variant = import.meta.env.VITE_VIEW_CACHE_VARIANT ?? 'default'

const outlet =
  variant === 'cold'
    ? undefined
    : createViewCacheOutlet({ prerender: viewCachePrerender() })

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload:
      variant === 'cold'
        ? 'intent'
        : { data: 'intent', prerender: 'pointerdown' },
    outlet,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
