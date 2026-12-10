import { createRouter } from '@tanstack/react-router'
import {
  activityPrerender,
  createActivityOutlet,
} from '@tanstack/react-router/activity'
import { routeTree } from './routeTree.gen'

export const variant = import.meta.env.VITE_ACTIVITY_VARIANT ?? 'default'

const outlet =
  variant === 'cold'
    ? undefined
    : createActivityOutlet({ prerender: activityPrerender() })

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
