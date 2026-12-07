import { expectTypeOf } from 'vitest'
import { createRouter as createWebRouter } from '@tanstack/react-router'
import {
  NativeScriptRouter,
  NativeScriptRouterProvider,
  Router,
  createNativeScriptRouter,
  createRootRoute,
  startNativeScriptApp,
} from '../src'
import type { AnyNativeScriptRouter } from '../src'

declare module '@tanstack/react-router/native' {
  interface NativeRouteOptionsExtensions {
    presentation?: 'push' | 'modal'
  }
}

const routeTree = createRootRoute({
  native: (context) => ({
    title: context.pathname,
    headerShown: ({ canGoBack }) => canGoBack,
    headerStyle: {
      backgroundColor: 'white',
      color: 'black',
      flat: true,
    },
    animated: true,
    transition: { name: 'slideLeft' },
    presentation: 'push',
  }),
})

const router = createNativeScriptRouter({
  routeTree,
  initialPath: '/account',
})

const anyNativeRouter: AnyNativeScriptRouter = router
const constructedRouter: AnyNativeScriptRouter = new Router({ routeTree })
void constructedRouter
expectTypeOf(Router).toEqualTypeOf<typeof NativeScriptRouter>()
void anyNativeRouter.back()
NativeScriptRouterProvider({ router })
void startNativeScriptApp({ router })

const sharedRouter = createWebRouter({ routeTree })
NativeScriptRouterProvider({ router: sharedRouter })
void startNativeScriptApp({ router: sharedRouter })

// @ts-expect-error A web Router is accepted at the aliased app boundary, but is not itself a NativeScriptRouter.
const invalidNativeRouter: AnyNativeScriptRouter = sharedRouter
void invalidNativeRouter

createNativeScriptRouter({
  routeTree,
  // @ts-expect-error Native pages cannot be synthesized for seeded entries.
  initialEntries: ['/', '/account'],
})
