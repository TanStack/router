---
title: Preloading
---

Preloading in TanStack Router is a way to load a route before the user actually navigates to it. This is useful for routes that are likely to be visited by the user next. For example, if you have a list of posts and the user is likely to click on one of them, you can preload the post route so that it's ready to go when the user clicks on it.

## Supported Preloading Strategies

- Intent
  - Preloading by **"intent"** works by using hover and touch start events on `<Link>` components to preload the dependencies for the destination route.
  - This strategy is useful for preloading routes that the user is likely to visit next.
- Viewport Visibility
  - Preloading by **"viewport**" works by using the Intersection Observer API to preload the dependencies for the destination route when the `<Link>` component is in the viewport.
  - This strategy is useful for preloading routes that are below the fold or off-screen.
- Render
  - Preloading by **"render"** works by preloading the dependencies for the destination route as soon as the `<Link>` component is rendered in the DOM.
  - This strategy is useful for preloading routes that are always needed.

## How long does preloaded data stay in memory?

Successful preloaded loader results can enter the router's in-memory cache with
two independent policies:

- **Freshness defaults to 30 seconds.** Configure it with
  `defaultPreloadStaleTime` or a route's `preloadStaleTime`.
- **The unused retention window defaults to 5 minutes.** Configure it with
  `defaultPreloadGcTime` or a route's `preloadGcTime`. Older unused entries
  are eligible for pruning during a later cache reconciliation.
- **The speculative lane is never promoted into router state.** Navigation
  creates its own presentation and runs its own `beforeLoad` chain. It can reuse
  cached loader data or join a loader that is still in flight.

If you need more control over preloading, caching and/or garbage collection of preloaded data, you should use an external caching library like [TanStack Query](https://tanstack.com/query).

The simplest way to preload routes for your application is to set the `defaultPreload` option to `intent` for your entire router:

<!-- ::start:framework -->

# React

```tsx
import { createRouter } from '@tanstack/react-router'

const router = createRouter({
  // ...
  defaultPreload: 'intent',
})
```

# Solid

```tsx
import { createRouter } from '@tanstack/solid-router'

const router = createRouter({
  // ...
  defaultPreload: 'intent',
})
```

<!-- ::end:framework -->

This will turn on `intent` preloading by default for all `<Link>` components in your application. You can also set the `preload` prop on individual `<Link>` components to override the default behavior.

<!-- ::start:framework -->

# React

## Separate code and data schedules (experimental)

> **Experimental:** Trigger factories, preload plans, the new `preload` and `defaultPreload` forms, and `preloadRouteCode` are subject to change. Existing string strategies keep their behavior.

```tsx
import { Link, createRouter, type PreloadPlan } from '@tanstack/react-router'
import {
  any,
  focus,
  hover,
  idle,
  preloadPlan,
  visible,
} from '@tanstack/react-router/triggers'

const plan = {
  code: idle(),
  data: any(hover({ delay: 80 }), focus()),
} satisfies PreloadPlan
const router = createRouter({ routeTree, defaultPreload: preloadPlan(plan) })

// Warm code on visibility instead. Keep the router's full preload on hover or focus.
const product = (
  <Link
    to="/products/$id"
    params={{ id: '42' }}
    preload={{ ...plan, code: visible() }}
  >
    View product
  </Link>
)
```

`code` imports the matched branch's lazy route options, normal and pending components, and split loader modules. It evaluates module top-level code but doesn't call `beforeLoad` or execute loaders. `data` starts a **full** `router.preloadRoute`, loading code as needed. It doesn't wait for `code`. For example, hovering before idle starts the full preload immediately. Navigation never waits for a trigger.

If both targets use the same trigger, only the full preload runs. It can skip a split loader import when data is fresh or the route has `preload: false`. A `beforeLoad` can also stop the preload before it reaches a child route.

Omit `preload` to inherit the whole router default. `false` disables speculation. A trigger alone means `{ data: trigger }` on either the router or Link. A plan **replaces** the default: `{ code: idle() }` never schedules data. To reuse part of a plan, spread it or reference its fields explicitly. `createLink` accepts the same inputs. Forward the ref and element props to a stable anchor. If the host needs to replace that element, key the Link so it remounts too.

`preloadPlan({ code, data })` is optional. It type-checks a plan literal and prepares its triggers once, without starting work. Hoist the result to share it between Links or pass it to `defaultPreload`. Each Link still owns its timers, subscriptions and destination. To customize a prepared plan, start with the original object as above. For type checking alone, use `satisfies PreloadPlan`.

React Link compares `preload` by reference. An inline plan can rerender Link and its custom host, but equivalent triggers keep their pending waits. For large lists or server rendering, hoist a static plan or use `defaultPreload`. Link does no preloading on the server, but JSX still evaluates inline options before calling Link. React Compiler can reuse values across updates; don't rely on it to share work across list items or server requests.

In a React Server Component, don't pass triggers or prepared plans across the Flight boundary. Define them in a `'use client'` wrapper, omit `preload` to inherit the client router default, or pass a legacy string such as `'intent'`.

Import only the factories you use. Explicit triggers set their own delays, independent of `preloadDelay` and `defaultPreloadDelay`.

A handled click cancels pending built-in delays and idle requests. If navigation is blocked, later hover and focus events still work. Custom triggers stay subscribed and own their timers. Retargeting, disabling or unmounting the Link disposes its subscriptions. Once all matched code is confirmed ready, code-only subscriptions stop; data subscriptions can fire again.

| Trigger                                           | When it fires and what it needs                                                                                                                                                                                             |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hover({ delay: 80 })`, `focus()`, `touchStart()` | Non-touch pointer entry, focus, or touch start respectively. Hover and focus default to no delay. Leaving or blurring cancels a pending delay.                                                                              |
| `intent({ delay: 50 })`                           | Hover or focus after the delay, or touch start immediately.                                                                                                                                                                 |
| `idle()`                                          | Requires `requestIdleCallback` and `cancelIdleCallback`. No implicit timeout. `idle({ timeout: 2000 })` allows work after the deadline even if busy. Equivalent Links share a wakeup and warm shared routes once per batch. |
| `visible()`                                       | Requires `IntersectionObserver`. Defaults to `rootMargin: '0px'` and no delay.                                                                                                                                              |
| `mount()`, `media(query)`                         | Client mount, or a matching `matchMedia` query and subsequent changes.                                                                                                                                                      |
| `any(visible(), idle())`                          | Either child can fire, even when the element is offscreen.                                                                                                                                                                  |
| `whileVisible(idle())`                            | Arms idle only while intersecting. Leaving cancels a pending wait, not an import already started.                                                                                                                           |

`whileVisible()` starts listening only after the browser reports visibility. It doesn't replay earlier events. Use `hover()` or `focus()` directly for a menu that someone might interact with as soon as it opens.

Supply missing browser APIs with a polyfill or choose a different trigger. There is no timer fallback for idle. Define custom factories once and call them inline. Keep nested objects and callbacks stable: primitive options compare by value, and plain option records compare shallowly.

```tsx
import { createTrigger } from '@tanstack/react-router/triggers'

const highlighted = createTrigger(({ element, fire, signal }) => {
  element.addEventListener('result-highlighted', fire, { signal })
})
const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
  const timer = setTimeout(fire, ms)
  return () => clearTimeout(timer)
})

const search = (
  <Link
    to="/search"
    preload={{ code: after({ ms: 500 }), data: highlighted() }}
  >
    Search
  </Link>
)
```

Use the binding's `AbortSignal` or return cleanup. A data trigger can fire repeatedly; the router decides whether its data is fresh. A code-only subscription stops after confirmed success for the current destination.

To warm a branch without a Link, call `await preloadRouteCode(router, { to: '/products/$id', params: { id: '42' } })` from `@tanstack/react-router`. It returns `true` only if every match is confirmed ready. A component that handles its own import failure or retains a custom preload hook can leave readiness unconfirmed (`false`). Other import errors reject. Either case allows a later retry.

### Identifying the preload trigger (experimental)

The loader's optional `preloadTrigger` is the **factory function** that started the full preload. Compare it by reference, without registration. Define a custom factory once and share that export between the Link and the loader. Calling `createTrigger` again creates a different identity, even with the same setup callback.

```tsx
import {
  any,
  createTrigger,
  hover,
  idle,
} from '@tanstack/react-router/triggers'
import type { PreloadTrigger } from '@tanstack/react-router'

export const highlighted = createTrigger(({ element, fire, signal }) => {
  element.addEventListener('highlighted', fire, { signal })
})

export const preload = any(idle(), hover({ delay: 100 }), highlighted())

export function freshness(trigger?: PreloadTrigger) {
  if (trigger === idle) {
    return 60_000
  }
  if (trigger === hover || trigger === highlighted) {
    return 5_000
  }
  return 0 // Navigation, imperative preloads or an unfamiliar factory
}
```

Use `<Link to="/posts" preload={preload} />`. In the loader, compare `preloadTrigger === hover`, not `hover()` or a name. `any()` and `whileVisible()` report the firing child. `intent()` reports `intent` for all its events. Different delays keep separate subscriptions but share the factory. Custom triggers still call `fire()` without arguments.

`preload` stays a boolean and `cause` is unchanged. Navigation, legacy strategies and imperative preloads have no factory. If a click joins an in-flight hover preload, it doesn't rerun the loader or replace `hover`. The trigger doesn't affect cache identity.

For a settled result, `shouldReload` sees the trigger of the **current** request. If idle finished and the user hovers, `shouldReload` sees `hover`, not `idle`. With TanStack Query, set `preloadStaleTime: 0` to let Query decide freshness after settlement, using `staleTime: freshness(preloadTrigger)` and the same query key.

<!-- ::end:framework -->

## Preload Delay

The string strategies `'intent'` and `'viewport'` wait **50 ms** by default. Leaving the link, blurring it or leaving the viewport cancels the corresponding wait. Touch intent preloads immediately.

The experimental React factories `intent()` and `visible()` have **no delay** by default and ignore `preloadDelay` and `defaultPreloadDelay`. To match the string strategies' default timing and viewport margin, use `intent({ delay: 50 })` and `visible({ rootMargin: '100px', delay: 50 })`. For hover, `intent()` uses non-touch pointer entry. Move any `onMouseEnter` guard that calls `preventDefault()` to `onPointerEnter`.

React's `'render'` fires once per mounted Link. `mount()` fires on each new binding, for example when a recycled row changes destination. Strict Mode can replay setup in development. The router can reuse a pending or fresh load, so a trigger firing doesn't necessarily run the loader again.

To change the delay for string strategies, set `defaultPreloadDelay` on your router:

<!-- ::start:framework -->

# React

```tsx
import { createRouter } from '@tanstack/react-router'

const router = createRouter({
  // ...
  defaultPreloadDelay: 100,
})
```

# Solid

```tsx
import { createRouter } from '@tanstack/solid-router'

const router = createRouter({
  // ...
  defaultPreloadDelay: 100,
})
```

<!-- ::end:framework -->

You can also set the `preloadDelay` prop on individual `<Link>` components to override the default behavior on a per-link basis.

## Built-in Preloading, Freshness, and Retention

If you're using the built-in loaders, you can control how long preloaded data is considered fresh by setting either `routerOptions.defaultPreloadStaleTime` or `routeOptions.preloadStaleTime` to a number of milliseconds. **By default, preloaded data is considered fresh for 30 seconds.**

Freshness and retention are separate. `preloadStaleTime` controls whether the
retained loader result can be reused without another loader call.
`preloadGcTime` (or `defaultPreloadGcTime`) controls when an unused preload
result becomes eligible for pruning during a later cache reconciliation; it
does not schedule a timer to evict the result at that exact moment. Both preload
GC options default to 5 minutes.

To change this, you can set the `defaultPreloadStaleTime` option on your router:

<!-- ::start:framework -->

# React

```tsx
import { createRouter } from '@tanstack/react-router'

const router = createRouter({
  // ...
  defaultPreloadStaleTime: 10_000,
})
```

# Solid

```tsx
import { createRouter } from '@tanstack/solid-router'

const router = createRouter({
  // ...
  defaultPreloadStaleTime: 10_000,
})
```

<!-- ::end:framework -->

Or, you can use the `routeOptions.preloadStaleTime` option on individual routes:

```tsx
// src/routes/posts.$postId.tsx
export const Route = createFileRoute('/posts/$postId')({
  loader: async ({ params }) => fetchPost(params.postId),
  // Reload preloaded data when it is more than 10 seconds old
  preloadStaleTime: 10_000,
})
```

Client-side preloading runs each route's `beforeLoad` with `preload: true`.
Every later preload or navigation runs its own `beforeLoad` chain, so a
navigation observes `preload: false` even when an identical preload is still
active. A later lane can reuse successful settled loader data or join loader
work that is still in flight, but it never reuses `beforeLoad` context or an
already-settled redirect, error, or not-found result. If joined loader work
later produces a terminal outcome, all current consumers of that flight observe
it. The `shouldReload` option remains loader-only.

If a route has `preload: false`, its speculative lane still runs `beforeLoad`,
but skips that route's loader. Navigation runs `beforeLoad` again and performs
the skipped loader work.

## Preloading with External Libraries

When integrating external caching libraries like React Query, which have their own mechanisms for determining stale data, you may want to override the default preloading and stale-while-revalidate logic of TanStack Router. These libraries often use options like staleTime to control the freshness of data.

To let an external cache make the freshness decision, set
`routerOptions.defaultPreloadStaleTime` or `routeOptions.preloadStaleTime` to
`0`. Settled preload data then becomes immediately stale in the Router, while
retention still follows `preloadGcTime`. Overlapping preload or navigation
consumers can still share in-flight loader work, and `shouldReload` can still
suppress a loader call.

For example:

<!-- ::start:framework -->

# React

```tsx
import { createRouter } from '@tanstack/react-router'

const router = createRouter({
  // ...
  defaultPreloadStaleTime: 0,
})
```

# Solid

```tsx
import { createRouter } from '@tanstack/solid-router'

const router = createRouter({
  // ...
  defaultPreloadStaleTime: 0,
})
```

<!-- ::end:framework -->

This would then allow you, for instance, to use an option like React Query's `staleTime` to control the freshness of your preloads.

## Preloading Manually

If you need to manually preload a route, use the router's `preloadRoute` method.
It accepts a standard TanStack `NavigateOptions` object and returns the
speculative match lane. An ordinary error or not-found thrown while loading is
represented in that returned lane; cancellation or control flow that produces
no reusable lane can return `undefined`.

<!-- ::start:framework -->

# React

```tsx
import { isNotFound } from '@tanstack/react-router'

function Component() {
  const router = useRouter()

  useEffect(() => {
    async function preload() {
      const matches = await router.preloadRoute({
        to: postRoute,
        params: { id: 1 },
      })

      const routeFailure = matches?.find(
        (match) =>
          match.status === 'error' ||
          match.status === 'notFound' ||
          isNotFound(match.error),
      )

      if (routeFailure) {
        // Inspect routeFailure.error
      }
    }

    preload()
  }, [router])

  return <div />
}
```

# Solid

```tsx
import { isNotFound } from '@tanstack/solid-router'

function Component() {
  const router = useRouter()

  createEffect(() => {
    async function preload() {
      const matches = await router.preloadRoute({
        to: postRoute,
        params: { id: 1 },
      })

      const routeFailure = matches?.find(
        (match) =>
          match.status === 'error' ||
          match.status === 'notFound' ||
          isNotFound(match.error),
      )

      if (routeFailure) {
        // Inspect routeFailure.error
      }
    }

    preload()
  })

  return <div />
}
```

<!-- ::end:framework -->

If you need to preload only the JS chunk of a route, you can use the router's `loadRouteChunk` method. It accepts a route object and returns a promise that resolves when the route chunk is loaded.

<!-- ::start:framework -->

# React

```tsx
function Component() {
  const router = useRouter()

  useEffect(() => {
    async function preloadRouteChunks() {
      try {
        const postsRoute = router.routesByPath['/posts']
        await Promise.all([
          router.loadRouteChunk(router.routesByPath['/']),
          router.loadRouteChunk(postsRoute),
          router.loadRouteChunk(postsRoute.parentRoute),
        ])
      } catch (err) {
        // Failed to preload route chunk
      }
    }

    preloadRouteChunks()
  }, [router])

  return <div />
}
```

# Solid

```tsx
function Component() {
  const router = useRouter()

  createEffect(() => {
    async function preloadRouteChunks() {
      try {
        const postsRoute = router.routesByPath['/posts']
        await Promise.all([
          router.loadRouteChunk(router.routesByPath['/']),
          router.loadRouteChunk(postsRoute),
          router.loadRouteChunk(postsRoute.parentRoute),
        ])
      } catch (err) {
        // Failed to preload route chunk
      }
    }

    preloadRouteChunks()
  })

  return <div />
}
```

<!-- ::end:framework -->
