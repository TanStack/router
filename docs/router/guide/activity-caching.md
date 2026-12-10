---
title: Activity Caching (Experimental)
---

> [!WARNING]
> Activity caching and its related APIs (`createActivityOutlet`, `ActivityOutlet`, `activityPrerender`, `route.activity`, `router.options.outlet`, `matchCache`, `retainByCount`, `'pointerdown'` preloading, and split `{ data, prerender }` preload options) are experimental and may change in minor releases.

By default, navigating away from a route unmounts its React tree and discards its component state and DOM. Activity caching keeps departed route views mounted inside hidden React `<Activity>` boundaries and reveals them when the user returns.

Use it when returning to a route should preserve local UI state such as form drafts, expanded panels, scroll offsets inside containers, or `<iframe>` elements, or when re-mounting a heavy React tree is slow. On pages where most navigation time is browser layout, gains are smaller because `<Activity mode="hidden">` hides DOM nodes with `display: none !important`, which drops layout boxes until the view is shown again.

## Requirements

Activity caching requires React 19.3 or later and is specific to `@tanstack/react-router`.

Import it from the `@tanstack/react-router/activity` subpath entry. Apps that do not import this subpath bundle no activity code.

## Setup

Pass `createActivityOutlet()` to the `outlet` option on `createRouter`:

```tsx
import { createRouter } from '@tanstack/react-router'
import { createActivityOutlet } from '@tanstack/react-router/activity'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  outlet: createActivityOutlet(),
})
```

Every `<Outlet />` below the root route keeps departed child views hidden and reveals them on revisit. The root route itself is never wrapped in `<Activity>`, so document shells in SSR and TanStack Start continue to render normally.

Nested layouts share cached ancestors when the URL switches between sibling branches. Navigating from `/foo/bar` to `/xyz` and then to `/foo/asdf` reveals the cached `/foo` layout with its state and DOM intact, keeps `/foo/bar` hidden, and mounts `/foo/asdf`.

## Per-route overrides

By default, all routes are eligible for caching (`defaultActivity: true`). Configure individual routes with the `activity` route option. When you pass a predicate function, it receives the route's typed match (`params`, `search`, `context`, and `loaderData`):

```tsx
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

// Always unmount on leave (for example, checkout or payment screens)
export const CheckoutRoute = createFileRoute('/checkout')({
  activity: false,
  component: CheckoutPage,
})

// Decide per match using a predicate
export const EditorRoute = createFileRoute('/editor/$docId')({
  validateSearch: z.object({ ephemeral: z.boolean().default(false) }),
  activity: (match) => !match.search.ephemeral,
  component: EditorPage,
})

// Override restore or prerender behavior for one route
export const DashboardRoute = createFileRoute('/dashboard')({
  activity: { restore: 'traverse', prerender: true },
  component: DashboardPage,
})
```

To make caching opt-in across the router, set `defaultActivity: false` on `createActivityOutlet` and enable `activity: true`, a predicate, or an options object on the routes you want to keep mounted:

```tsx
const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    defaultActivity: false,
  }),
})
```

## Restore modes

The `restore` option controls which navigations reveal a cached view:

- `'always'` (default) reveals cached views on any navigation, including link clicks, `router.navigate()`, and browser back/forward.
- `'traverse'` reveals a cached view only on a browser back, forward, or history `go` navigation to the history entry it was hidden at. Push and replace navigations, and traversals to other entries, mount a fresh view.

```tsx
const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    restore: 'traverse',
  }),
})
```

You can override `restore` on individual routes with `activity: { restore: 'always' }` or `activity: { restore: 'traverse' }`.

## Retention

Hidden views hold live React fibers and DOM nodes in memory, so `createActivityOutlet` bounds how many hidden trees stay mounted. The default retention policy keeps up to 5 visited views and up to 2 prerendered views:

```tsx
import { createRouter, retainByCount } from '@tanstack/react-router'
import { createActivityOutlet } from '@tanstack/react-router/activity'

const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    retention: retainByCount({ maxVisited: 5, maxPreloaded: 2 }),
  }),
})
```

`retention` accepts any `CacheEvictFn`: a function that receives the top match of each hidden tree, ordered most recently used first, and returns an iterable of matches to evict. Active routes on the current path are never passed. `match.preload` is `true` for prerendered trees and `false` for visited trees. Evicting a parent tree also unmounts its cached descendants.

Eviction runs lazily when routes commit or preload, with no background timers.

```tsx
const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    retention: (matches) => {
      let visited = 0
      return matches.filter((match) =>
        match.preload
          ? Date.now() - match.updatedAt > 10_000
          : match.routeId === '/heavy' || ++visited > 2,
      )
    },
  }),
})
```

The same `CacheEvictFn` and `retainByCount` helper also work with the router-level `matchCache` option to cap the loader data cache.

## Prerendering ahead of navigation

Attach `activityPrerender()` to `createActivityOutlet` to render preloaded routes inside hidden `<Activity>` trees before the user clicks:

```tsx
import { createRouter } from '@tanstack/react-router'
import {
  activityPrerender,
  createActivityOutlet,
} from '@tanstack/react-router/activity'

const router = createRouter({
  routeTree,
  defaultPreload: { data: 'intent', prerender: 'pointerdown' },
  outlet: createActivityOutlet({
    prerender: activityPrerender(),
  }),
})
```

Omit `prerender` from `createActivityOutlet` if you do not want speculative rendering.

You can also pass `prerender={activityPrerender()}` directly to an [`<ActivityOutlet />`](../api/router/activityOutletComponent.md) for scoped prerendering without a router-wide `createActivityOutlet`, or override the router-wide setting per outlet (including `default` or `prerender={false}` to turn prerendering off for that outlet). Without the `prerender` prop, `<ActivityOutlet />` uses the router-wide `prerender` if one is configured.

In React, `defaultPreload` and `<Link preload>` accept either a single trigger (`'intent'`, `'viewport'`, `'render'`, `'pointerdown'`, or `false`) or a split object `{ data?, prerender? }` to schedule loader preloading and hidden UI rendering separately:

```tsx
// Preload loader data on viewport entry, render hidden UI on hover/focus
<Link
  to="/issues/$id"
  params={{ id }}
  preload={{ data: 'viewport', prerender: 'intent' }}
/>

// Inherit the router's default data trigger, disable UI prerendering
<Link to="/settings" preload={{ prerender: false }} />

// Disable both data preloading and UI prerendering
<Link to="/logout" preload={false} />
```

When `data` is omitted in `{ data?, prerender? }`, it inherits the data trigger from `defaultPreload`. `'pointerdown'` fires as soon as a pointer is pressed on the link, giving the router a head start before `click` without triggering on passive hover.

Programmatic preloads accept a `prerender` flag as well:

```tsx
await router.preloadRoute({
  to: '/dashboard',
  prerender: true,
})
```

When multiple settings apply inside a prerender-enabled outlet, prerendering follows this precedence order:

1. Any ineligible route among the routes the prerender would mount (`activity: false`, a predicate returning `false`, or inheriting `defaultActivity: false`) blocks prerendering, including child routes below a preloaded layout.
2. Explicit `prerender` on `<Link preload={{ prerender }}>` or `router.preloadRoute({ prerender })`. Note that this cannot force a prerender into an outlet that has no `prerender` configured or sets `prerender={false}`.
3. Route `activity: { prerender: true | false }` across the routes the prerender would mount. A layout's setting covers its child routes, and `false` on any route wins over `true`.
4. `activityPrerender({ default })`, which defaults to `true`. Pass `activityPrerender({ default: false })` to prerender only routes or links that opt in.

When the user navigates to a prerendered view of the same route (same `remountDeps` key), the hidden tree always reveals in place and updates during the reveal commit with the navigation's fresh matches, search params, and loader data so layout and passive effects never see stale values. Loader data is never compared for equality. Prerenders still bypass `restore: 'traverse'`, and `router.invalidate()` or `router.clearCache()` still discards hidden prerenders.

## Scoped caching with `<ActivityOutlet />`

If you only want activity caching inside one layout (such as a tabbed workspace) without enabling it router-wide, render `<ActivityOutlet />` in place of `<Outlet />` in that layout:

```tsx
import { retainByCount } from '@tanstack/react-router'
import { ActivityOutlet } from '@tanstack/react-router/activity'

function WorkspaceLayout() {
  return (
    <div className="workspace">
      <TabBar />
      <ActivityOutlet retention={retainByCount({ maxVisited: 4 })} />
    </div>
  )
}
```

`<ActivityOutlet />` always renders an activity outlet and never defers to `router.options.outlet`, so you can compose it inside a custom router outlet (for example `outlet: () => <section><ActivityOutlet /></section>`). When `createActivityOutlet(...)` is configured on the router, its options (`restore`, `defaultActivity`, `prerender`, and `retention`) apply router-wide even if an `<ActivityOutlet />` rendered first, while passing `retention` or `prerender` on `<ActivityOutlet />` overrides those options for that outlet (`prerender={false}` disables prerendering for that outlet).

Do not wrap `<Outlet />` directly in your own `<Activity>` component; without TanStack Router's pinned router view, effects in a departed route can run with the next route's params and search state.

## Cache keys, data loading, and lifecycle

### View identity

A cached view is a route's component instance, matching normal TanStack Router rendering. Its identity is the route ID plus the JSON-serialized result of the route's `remountDeps` (`route.options.remountDeps ?? router.options.defaultRemountDeps`), the same key `<Match>` uses to remount a route component.

- By default, each route has one view: changing params, search params, or `loaderDeps` updates that view in place and carries component state over. When a hidden view is revealed for different params or search params, TanStack Router updates it in the reveal commit with the fresh matches so effects never see stale values.
- To keep a separate cached view per record (for example `/users/1` and `/users/2` each keeping their own state and scroll position), configure `remountDeps` on the route or `defaultRemountDeps` on the router:

```tsx
export const Route = createFileRoute('/users/$id')({
  remountDeps: ({ params }) => params,
  component: UserPage,
})
```

- Retention limits (`maxVisited` and `maxPreloaded`) count views, so a route without `remountDeps` holds at most one view.
- Prerendering another param of a route that already has a view (hidden or visible) does not create a second view. Configure `remountDeps` to prerender per record.

### Effects and router reads while hidden

While a view is hidden, React runs cleanup for `useEffect` and `useLayoutEffect`. Router hooks inside a hidden tree read a pinned snapshot of that route's settled location and matches with status `'idle'`, so background navigations elsewhere in the app do not re-render hidden views. When the user returns to the route, TanStack Router delivers the latest search params, params, and loader data in the reveal render so effects only see fresh values.

### Data cache and TanStack Query

Loader data retention (`gcTime`, `preloadGcTime`, `matchCache`) and view retention (`retention`) are evicted independently. If a route's loader data expires while its view is still hidden, revisiting the route runs the loader again and updates the surviving view with the new data before showing it.

Routes using TanStack Query work without extra configuration, including when `defaultGcTime: 0` is set on the router. Hidden components unsubscribe from queries and stop `refetchInterval` polling while hidden, then reconnect on reveal.

### Invalidation and logout

`router.invalidate()` and `router.clearCache()` apply to hidden views as well as loader data:

- `router.invalidate({ filter? })` immediately unmounts matching hidden views while keeping matching active views on screen to reload. If an invalidation redirects away from an active route before it finishes reloading (for example, an auth check in `beforeLoad` redirecting to `/login`), that departing route is discarded and not cached.
- `router.clearCache({ filter? })` immediately unmounts matching hidden views and marks matching active views so they will not be cached when the user navigates away.

Call `router.clearCache()` on logout before navigating away so authenticated DOM and component state are never retained:

```tsx
async function logout() {
  await auth.signOut()
  router.clearCache()
  await router.navigate({ to: '/login' })
}
```

### Error routes, blockers, and `<Navigate>`

- Routes in a `pending`, `error`, `notFound`, or `invalid` state, as well as any route that hits a render error caught by a route error boundary (including routes with a custom `onCatch` handler), are never cached on departure.
- When a route using `useBlocker({ withResolver: true })` is hidden while a prompt is open, the pending prompt resolves as staying so an abandoned navigation cannot replay on reveal. Departing blockers also release before a destination route's `<Navigate>` runs.
- A cached route that renders `<Navigate>` redirects again when revealed.

## Duplicate element IDs and hash scrolling

Cached views stay in the DOM in append-only order so React never reorders sibling nodes and browsers do not reload `<iframe>` elements. Because earlier hidden siblings remain in `document` ahead of the visible view, hard-coded `id` attributes can exist in more than one cached view at the same time.

URL hash navigation still scrolls to the matching element in the visible view and respects `hashScrollIntoView` and scroll restoration, because TanStack Router resolves the hash target to the visible element.

All other ID-based browser features remain the application's responsibility:

- Use `React.useId()` for `<label htmlFor>`, `aria-labelledby`, `aria-describedby`, `form`, popover targets, and SVG `url(#id)` references.
- Scope radio button `name` attributes per view instance (for example with `useId()`) so hidden radios do not share a group with visible ones.
- Avoid CSS `#id` selectors and `document.getElementById()` inside cached routes.
- In Playwright or Testing Library tests, prefer visibility-aware locators such as `getByRole()` or `:visible` over queries that match hidden DOM nodes.

## Known limitations

- Hidden siblings remain in `document`, so structural CSS selectors (`:first-child`, `:nth-child`, `:only-child`, `* + *`, `:has()`) can match hidden views.
- Hidden views read a pinned snapshot of router state, but `useMatchRoute()`, `<MatchRoute>`, and `router.latestLocation` still read the live router.
- `<video>` and `<audio>` elements continue playing when hidden unless you pause them in `useEffect` or `useLayoutEffect` cleanup (standard React `<Activity>` behavior).
- React `<ViewTransition>` cannot animate activity reveals because router store updates run synchronously. Browser view transitions via `defaultViewTransition` still work.
- For SSR and TanStack Start, server and client must both render `<Activity>` with the same tree shape below the outlet (which `createActivityOutlet` and `<ActivityOutlet />` handle automatically) so `useId()` values and hydration boundaries match.

## Try the demo

The repository includes interactive demo apps in `e2e/react-router/activity-caching` and `e2e/react-start/activity-caching`.

From `e2e/react-router/activity-caching`, start any variant:

```sh
pnpm dev:default       # createActivityOutlet() + activityPrerender(), restore: 'always'
pnpm dev:cold          # Classic Outlet baseline without <Activity>
pnpm dev:traverse      # restore: 'traverse' (back/forward only)
pnpm dev:opt-in        # defaultActivity: false + activityPrerender({ default: false })
pnpm dev:custom-evict  # Custom retention callback + matchCache caps
```

The app includes a telemetry HUD showing click-to-paint, click-to-ready (when dashboard content including Suspense data paints, also logged to the console), and commit timings, mount and effect counts, live DOM node count, loader cache entries, and a runtime variant switcher. Its A/B navigation loop can target `/heavy` (500, 1500, or 5000 DOM nodes) or the `/expensive` dashboard (reporting median click-to-ready).

The `/expensive` route (the "Dashboard" sidebar link) benchmarks React work with preset links and search params that isolate each cost (`0` disables it): `components` (default `3000`, components using hooks and context that render text only), `rows` (default `50000`, generating, filtering, sorting, and aggregating rows during render alongside a chart and table with filter, sort, zoom, and scroll state), and `fetchMs` (default `300`, a `useSuspenseQuery` fetched on mount without a route loader). Run `pnpm bench:e2e` followed by `pnpm bench:report` to measure the full matrix, including dashboard scenarios for per-cost revisits, browser Back, and hover-plus-click first visits with prerendering.

For the TanStack Start SSR demo, run `pnpm dev:default` or `pnpm dev:cold` from `e2e/react-start/activity-caching`.
