import { QueryClient } from '@tanstack/react-query'
import { createRouter, retainByCount } from '@tanstack/react-router'
import {
  viewCachePrerender,
  createViewCacheOutlet,
} from '@tanstack/react-router/view-cache'
import { routeTree } from './routeTree.gen'
import { variant } from './variant'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { gcTime: variant === 'custom-evict' ? 0 : 5 * 60_000 },
  },
})

function createOutlet() {
  switch (variant) {
    case 'cold':
      return undefined
    case 'history':
      return createViewCacheOutlet({
        restore: 'history',
        prerender: viewCachePrerender(),
      })
    case 'opt-in':
      return createViewCacheOutlet({
        defaultViewCache: false,
        prerender: viewCachePrerender({ mode: 'opt-in' }),
      })
    case 'custom-evict':
      return createViewCacheOutlet({
        // Keep 2 visited views, drop prerendered views whose data is older
        // than 10 s and never keep the heavy benchmark route hidden.
        evict: (matches) => {
          let visited = 0
          return matches.filter((match) =>
            match.preload
              ? Date.now() - match.updatedAt > 10_000
              : match.routeId === '/heavy' || ++visited > 2,
          )
        },
        prerender: viewCachePrerender(),
      })
    default:
      return createViewCacheOutlet({ prerender: viewCachePrerender() })
  }
}

export const router = createRouter({
  routeTree,
  context: { queryClient },
  scrollRestoration: true,
  defaultPreload:
    variant === 'cold'
      ? 'intent'
      : { data: 'intent', prerender: 'pointerdown' },
  matchCache:
    variant === 'custom-evict'
      ? retainByCount({ maxVisited: 3, maxPreloaded: 1 })
      : undefined,
  outlet: createOutlet(),
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
