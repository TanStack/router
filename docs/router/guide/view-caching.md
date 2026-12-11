---
title: View Caching (Experimental)
---

> [!WARNING]
> View Caching and its related APIs (`createViewCacheOutlet`, `ViewCacheOutlet`, `viewCachePrerender`, the `viewCache` route option, the `viewCache` navigation option, `router.options.outlet`, `matchCache`, `retainByCount`, `'pointerdown'` preloading, and split `{ data, prerender }` preload options) are experimental and may change in minor releases.

When the user leaves a route, React normally unmounts that route's components, and their state and DOM are gone. With view caching, TanStack Router keeps the route the user left mounted but hidden inside a React [`<Activity>`](https://react.dev/reference/react/Activity) boundary. When the user comes back, it shows that same tree again instead of mounting a new one.

For example, a user types half a comment on `/posts/1`, opens `/settings`, and then clicks back to `/posts/1`. Without view caching, the comment box is empty again. With view caching, the draft is still there, along with the scroll position of any scrolling containers on the page.

View Caching helps when returning to a route should keep local UI state (such as form drafts, expanded panels, scroll positions inside containers, or loaded `<iframe>` elements) or when mounting a large React tree is slow. It helps less on pages where browser layout dominates navigation time: `<Activity mode="hidden">` hides the DOM with `display: none !important`, so the browser still lays the page out again when it becomes visible.

## Requirements

View Caching requires React 19.3 or later and is only available in `@tanstack/react-router`. The `@tanstack/react-router/view-cache` subpath does not check the React version and has no fallback. React 18, 19.0, and 19.1 have no `<Activity>` export: depending on the bundler, the build reports the missing export or the view cache outlet throws React's "Element type is invalid" error when it renders. React 19.2 renders it but has `<Activity>` bugs that 19.3 fixes. The rest of `@tanstack/react-router` keeps working with React 18 and 19 as before.

Import it from the `@tanstack/react-router/view-cache` subpath. If your app never imports that subpath, none of the view cache code ends up in your bundle.

## Setup

Pass `createViewCacheOutlet()` as the `outlet` option of `createRouter`:

```tsx
import { createRouter } from '@tanstack/react-router'
import { createViewCacheOutlet } from '@tanstack/react-router/view-cache'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  outlet: createViewCacheOutlet(),
})
```

Every `<Outlet />`, including the one in the root route, now keeps the child routes the user leaves mounted but hidden, and shows them again when the user returns. The root route is always on screen and is never hidden itself, so the document shell that SSR and TanStack Start render is unaffected.

Layouts are cached as well, together with their hidden child routes. Say `/foo` is a layout with the child routes `/foo/bar` and `/foo/asdf`, and the user visits `/foo/bar`, then `/xyz`, then `/foo/asdf`:

1. Leaving `/foo/bar` for `/xyz` hides the `/foo` layout, with `/foo/bar` still inside it.
2. Going to `/foo/asdf` shows the hidden `/foo` layout again with its state and DOM, and mounts `/foo/asdf` inside it.
3. `/foo/bar` stays hidden inside the layout, ready for when the user goes back to it.

## Per-route overrides

By default, every route can be cached (`defaultViewCache: true`). Use the `viewCache` route option (typed once your app imports `@tanstack/react-router/view-cache`) to change that for a single route. It accepts `false`, `true`, an object, or a function:

- `false` never keeps the route mounted after the user leaves it and never [prerenders](#prerendering-ahead-of-navigation) it.
- `true` caches the route with the outlet's settings.
- An object caches the route, even under `defaultViewCache: false`, and changes its settings.
- Without `viewCache`, the outlet's `defaultViewCache` decides.

A function receives the route's typed match (`params`, `search`, `context`, and `loaderData`) and returns `true`, `false`, or an object for that match. TanStack Router calls it whenever it reads the option: when the user leaves the route (with the match as it was on screen), when a hidden view could be shown again (with the incoming match), and before a prerender mounts the route (with the preloaded match). It can run several times per navigation, so keep it free of side effects:

```tsx
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

// Never keep this route mounted after leaving it (for example, checkout or payment screens)
export const CheckoutRoute = createFileRoute('/checkout')({
  viewCache: false,
  component: CheckoutPage,
})

// Keep the editor mounted unless the URL has `?ephemeral=true`
export const EditorRoute = createFileRoute('/editor/$docId')({
  validateSearch: z.object({ ephemeral: z.boolean().default(false) }),
  viewCache: (match) => !match.search.ephemeral,
  component: EditorPage,
})

// Prerender this route, and start over when a link leads back to it
export const DashboardRoute = createFileRoute('/dashboard')({
  viewCache: { revisit: 'fresh', prerender: true },
  component: DashboardPage,
})

// Decide per match: links to a draft always open a fresh editor
export const DocRoute = createFileRoute('/docs/$docId')({
  viewCache: (match) => ({
    revisit: match.params.docId.startsWith('draft-') ? 'fresh' : 'reuse',
  }),
  component: DocPage,
})
```

The object has these keys, all plain values (use the function form to compute them per match):

- `revisit` overrides the outlet's [`revisit`](#revisiting-a-route) setting for this route.
- `prerender: true` asks for the route to be [prerendered](#prerendering-ahead-of-navigation), and `prerender: false` never prerenders it (see [Which setting wins](#which-setting-wins)). With either value, the route is still cached after a visit.

To cache only the routes that ask for it, set `defaultViewCache: false` on `createViewCacheOutlet`. Then only routes whose `viewCache` is or returns `true` or an object are cached:

```tsx
const router = createRouter({
  routeTree,
  outlet: createViewCacheOutlet({
    defaultViewCache: false,
  }),
})

// An object opts the route in, even under defaultViewCache: false
export const DashboardRoute = createFileRoute('/dashboard')({
  viewCache: { prerender: true },
  component: DashboardPage,
})
```

A layout that is not cached takes its child routes with it. When the user leaves a layout, the layout and every child route inside it are unmounted unless the layout itself can be cached. To keep a board inside `/workspace` cached under `defaultViewCache: false`, opt in both routes:

```tsx
export const WorkspaceRoute = createFileRoute('/workspace')({
  viewCache: true,
  component: WorkspaceLayout,
})

export const BoardRoute = createFileRoute('/workspace/board')({
  viewCache: true,
  component: BoardPage,
})
```

## Back and forward

The browser's back and forward buttons (and `history.back()`, `history.go()`, and `router.history.back()`) always show the view that the target history entry showed, if it is still cached. The user returns to exactly the state they left, whatever the revisit settings below say. This also holds inside a nested layout: going back several entries at once shows the layout and child views that the target entry showed. If that history entry's view was evicted or never cached, TanStack Router falls back to the [revisit behavior](#revisiting-a-route) below.

To keep a route from returning to a cached view on back or forward:

- Set `viewCache: false` on the route (or use `defaultViewCache: false` without opting the route in) so it is never kept hidden after leaving it.
- Call `router.invalidate({ filter })` to unmount matching hidden views immediately (and prevent matching visible views from being cached if the user leaves before revalidation succeeds).
- Call `router.clearCache({ filter })` to unmount matching hidden views and mark matching visible views so they are not cached when the user leaves them.
- Use a custom [`evict`](#eviction) callback to unmount specific hidden views right after navigation.

## Revisiting a route

The `revisit` setting decides what push and `replace: true` navigations to a route do when it has a hidden view, for example link clicks, `router.navigate()`, `<Navigate>`, and `redirect()`:

- `'reuse'` (default) shows the most recently hidden view that the user visited for that match. If the user has not visited one, it shows a [prerendered view](#prerendering-ahead-of-navigation) if one exists, and otherwise mounts a new view.
- `'fresh'` shows a [prerendered view](#prerendering-ahead-of-navigation) for that match if one exists, and otherwise mounts a new view. Any previously visited hidden views for that match stay cached, so pressing Back still returns to each one.

If the target match is already visible in that outlet (for example, changing a search param outside `loaderDeps`, or navigating between child routes inside the same layout), the visible view always stays mounted in place under both `'reuse'` and `'fresh'`.

```tsx
const router = createRouter({
  routeTree,
  outlet: createViewCacheOutlet({
    revisit: 'fresh',
  }),
})
```

Choose `'fresh'` when clicking a navigation link should start over, while pressing Back should return the user to where they were. For example, a user types a filter into a local input on `/inbox` and checks a few messages, then opens a message to read it. Clicking "Inbox" in the sidebar mounts a new inbox with an empty filter and no selection. Pressing Back twice then returns to the first inbox, with their filter text and checked messages intact.

Under `'fresh'`, one route can have several hidden views, one for each history entry it was left at. Each counts toward the [eviction](#eviction) limits.

You can set `revisit` for one route with `viewCache: { revisit: 'fresh' }`, and for the child routes of one outlet with [`<ViewCacheOutlet revisit="fresh" />`](#scoped-caching-with-viewcacheoutlet-).

Once the user visits a [prerendered view](#prerendering-ahead-of-navigation) and leaves it, it becomes a regular visited hidden view.

### Per navigation

A single navigation can choose with the `viewCache` navigation option, which `<Link>`, `useNavigate()`, `router.navigate()`, `<Navigate>`, `redirect()`, and `linkOptions()` accept once your app imports `@tanstack/react-router/view-cache`. It wins over the route and outlet settings, and back and forward navigations ignore it.

A "New search" link in the header of a search result's detail page can open a blank search page, while Back still returns to the search the user left:

```tsx
<Link to="/search" viewCache="fresh">
  New search
</Link>
```

A link to the page that is already on screen keeps that view, even with `viewCache="fresh"`, as described above.

Under a `'fresh'` outlet, a "Back to results" breadcrumb can return to the results the user left, with their scroll position and expanded rows:

```tsx
<Link to="/search" viewCache="reuse">
  Back to results
</Link>
```

The same works for programmatic navigation:

```tsx
navigate({ to: '/search', viewCache: 'fresh' })
```

For each navigation, the first of these that is set decides: the navigation's `viewCache`, the route's `viewCache: { revisit }`, the `revisit` prop of the [`<ViewCacheOutlet />`](#scoped-caching-with-viewcacheoutlet-) that renders the route, and the `revisit` option of `createViewCacheOutlet`. Without any of them, it is `'reuse'`. A `redirect()` uses its own `viewCache` option; the `viewCache` option from the navigation that triggered the redirect does not carry over.

## Eviction

Each hidden view keeps its React components and DOM nodes in memory, so `createViewCacheOutlet` limits how many stay mounted. By default it keeps up to 5 views the user visited and up to 2 [prerendered](#prerendering-ahead-of-navigation) views. That is the same as passing:

```tsx
import { createRouter, retainByCount } from '@tanstack/react-router'
import { createViewCacheOutlet } from '@tanstack/react-router/view-cache'

const router = createRouter({
  routeTree,
  outlet: createViewCacheOutlet({
    evict: retainByCount({ maxVisited: 5, maxPreloaded: 2 }),
  }),
})
```

`maxPreloaded` counts prerendered views: across TanStack Router, a "preloaded" match is one that a preload loaded and the user has not visited since, and for view caching that is a prerendered view. Pass `Infinity` for a cap you don't want to limit. When there are more hidden views than the caps allow, the ones hidden or prerendered longest ago are unmounted. Preloading a view that is already hidden does not move it up in this order.

Hidden views are counted per `evict` function. All outlets without their own `evict` use the same function, from `createViewCacheOutlet({ evict })` or the default, so they share one count. A [`<ViewCacheOutlet evict={...}>`](../api/router/viewCacheOutletComponent.md) has its own count, unless another outlet passes the same function object. To share a count between two outlets, create the function once outside the components:

```tsx
// Both panels together keep at most 3 visited and 1 prerendered hidden view
const panelEvict = retainByCount({ maxVisited: 3, maxPreloaded: 1 })

function LeftPanel() {
  return <ViewCacheOutlet evict={panelEvict} />
}

function RightPanel() {
  return <ViewCacheOutlet evict={panelEvict} />
}
```

Calling `retainByCount(...)` inside a component, as in the [scoped caching example](#scoped-caching-with-viewcacheoutlet-), creates a new function on every render. That is fine for a single outlet: the outlet counts all its hidden views with the function from its latest render, so nothing is reset.

For full control, pass your own function as `evict` (a `CacheEvictFn`). It receives one match per hidden view, newest first (most recently hidden or prerendered), and returns the matches whose views should be unmounted. In development, TanStack Router warns when it returns a match it was not given:

- Each match is the top-most route of a hidden view. A hidden layout counts as one view, and unmounting it also unmounts the hidden child views inside it. A child route hidden inside a layout that is still on screen, such as `/foo/bar` while the user is on `/foo/asdf`, is a view of its own. A `routeId` check in this function therefore only sees these top-most matches. To keep a route from ever being cached, use [`viewCache: false`](#per-route-overrides) instead.
- Routes currently on screen are never passed.
- `match.preload` is `true` for prerendered views and `false` for views the user visited.

The function runs after each navigation and after each prerender. There are no background timers. This example never keeps `/heavy` hidden, and keeps at most 3 other visited views and 1 prerendered view:

```tsx
const router = createRouter({
  routeTree,
  outlet: createViewCacheOutlet({
    evict: (matches) => {
      let visited = 0
      let prerendered = 0
      return matches.filter(
        (match) =>
          match.routeId === '/heavy' ||
          (match.preload ? ++prerendered > 1 : ++visited > 3),
      )
    },
  }),
})
```

This one keeps only the newest hidden view of each route, so of `/users/1`, `/users/2`, and `/users/3` only the user page seen last stays hidden. It sets no limit on how many different routes stay hidden:

```tsx
outlet: createViewCacheOutlet({
  evict: (matches) => {
    const seen = new Set<string>()
    return matches.filter((match) => {
      if (seen.has(match.routeId)) {
        return true
      }
      seen.add(match.routeId)
      return false
    })
  },
}),
```

You can also pass `retainByCount` or a custom function to the router's `matchCache` option to limit cached loader data. See [Data cache and TanStack Query](#data-cache-and-tanstack-query).

## Prerendering ahead of navigation

[Preloading](./preloading.md) runs a route's loaders before the user clicks a link. Without a `prerender` option, preloading only loads data. Passing `viewCachePrerender()` to `createViewCacheOutlet` also renders the route's components in a hidden `<Activity>`, so clicking the link shows a tree that already exists:

```tsx
import { createRouter } from '@tanstack/react-router'
import {
  viewCachePrerender,
  createViewCacheOutlet,
} from '@tanstack/react-router/view-cache'

const router = createRouter({
  routeTree,
  defaultPreload: { data: 'intent', prerender: 'pointerdown' },
  outlet: createViewCacheOutlet({
    prerender: viewCachePrerender(),
  }),
})
```

Prerendering here means rendering React components in the browser, hidden, before a navigation, as React's `<Activity>` and the browser's speculation rules use the word. It is unrelated to [static prerendering](../../start/framework/react/guide/static-prerendering.md) in TanStack Start, which renders pages to HTML at build time.

A prerender only starts when the router is not in the middle of a navigation and every preloaded route loaded successfully. It renders only the routes that are not already on screen or hidden. For example, preloading `/foo/asdf` while `/foo/bar` is on screen prerenders only `/foo/asdf` inside the existing `/foo` layout.

### Choosing when to load data and when to render

In React, `defaultPreload` and `<Link preload>` accept either a single trigger (`'intent'`, `'viewport'`, `'render'`, or `'pointerdown'`), `false`, or an object `{ data?, prerender? }` with separate triggers for loading data and for rendering the hidden UI. That way you can, for example, load data as soon as a link scrolls into view and render the hidden UI only when the user hovers it:

```tsx
// Load data when the link is near the viewport, render the hidden UI on hover or focus
<Link
  to="/issues/$id"
  params={{ id }}
  preload={{ data: 'viewport', prerender: 'intent' }}
/>

// Load data with the router's default trigger, never render the hidden UI
<Link to="/settings" preload={{ prerender: false }} />

// No data preloading and no prerendering
<Link to="/logout" preload={false} />
```

How the two forms behave:

- A single trigger such as `preload="intent"` on a `<Link>` sets only the `data` trigger. It is short for `preload={{ data: 'intent' }}`. It does not turn prerendering off; use `prerender: false` for that.
- A key the link leaves out comes from `defaultPreload` when `defaultPreload` is an object. When `defaultPreload` is a single trigger, it is the `data` trigger, and `prerender` stays unset.
- While `prerender` is unset, preloads started by the `data` trigger may also render the hidden UI. The routes and `viewCachePrerender({ mode })` decide (see [Which setting wins](#which-setting-wins)).
- Once the object has a `prerender` value (its own or from `defaultPreload`), the link decides for each preload: a preload started by the `prerender` trigger renders the hidden UI, and a preload started by the `data` trigger only loads data. `prerender: false` means the link never prerenders.
- The `prerender` trigger loads data too, because the router needs loader data before it can render the route. If `data` and `prerender` are the same trigger, that trigger does both.
- `'pointerdown'` fires as soon as the mouse button, finger, or pen is pressed on the link. The `click` event only fires when it is released, so the router gets a head start, and moving the pointer over the link without pressing does not trigger it.

For example, with `defaultPreload: { data: 'intent', prerender: 'pointerdown' }`:

| Link                                               | Hover, focus, or touch               | Press                     |
| -------------------------------------------------- | ------------------------------------ | ------------------------- |
| `<Link to="/a">`                                   | Loads data                           | Loads data and prerenders |
| `<Link to="/a" preload="intent">`                  | Loads data                           | Loads data and prerenders |
| `<Link to="/a" preload={{ data: 'viewport' }}>`    | Nothing (data loads in the viewport) | Loads data and prerenders |
| `<Link to="/a" preload="viewport">`                | Nothing (data loads in the viewport) | Loads data and prerenders |
| `<Link to="/a" preload={{ prerender: false }}>`    | Loads data                           | Nothing                   |
| `<Link to="/a" preload={{ prerender: 'intent' }}>` | Loads data and prerenders            | Nothing                   |
| `<Link to="/a" preload={false}>`                   | Nothing                              | Nothing                   |

With `defaultPreload: 'intent'` instead, `prerender` stays unset unless a link sets it, and [the routes and the default decide](#which-setting-wins):

| Link                                                    | Hover, focus, or touch                         | Press                     |
| ------------------------------------------------------- | ---------------------------------------------- | ------------------------- |
| `<Link to="/a">`                                        | Loads data, and prerenders if the routes allow | Nothing                   |
| `<Link to="/a" preload={{ prerender: false }}>`         | Loads data                                     | Nothing                   |
| `<Link to="/a" preload={{ prerender: 'pointerdown' }}>` | Loads data                                     | Loads data and prerenders |

Programmatic preloads accept a `prerender` flag as well:

```tsx
await router.preloadRoute({
  to: '/dashboard',
  prerender: true,
})
```

### Which setting wins

Several settings can turn prerendering on or off. Inside an outlet that has prerendering enabled, TanStack Router checks them in this order, and the first one that applies decides:

1. The routes saying no. If any route the prerender would mount cannot be cached (`viewCache: false`, a function that returns `false`, or no `viewCache` under `defaultViewCache: false`) or its `viewCache` is or returns `{ prerender: false }`, nothing is prerendered. This includes child routes below a preloaded layout.
2. The link or call, if it has a `prerender` value. For a link with a `prerender` trigger (its own or one inherited from a `defaultPreload` object), a preload started by that trigger prerenders and any other preload does not. `prerender: false` never prerenders. For `router.preloadRoute({ prerender })`, `true` prerenders and `false` does not.
3. The routes saying yes: `viewCache: { prerender: true }` on any route the prerender would mount, for example on a layout whose child routes leave `prerender` unset.
4. The mode: `viewCachePrerender({ mode })`. With `'opt-out'` (the default), the preload prerenders. With `'opt-in'`, it does not, so only routes with `viewCache: { prerender: true }`, links with a `prerender` trigger, and `router.preloadRoute({ prerender: true })` calls prerender.

Step 2 is skipped for a `router.preloadRoute()` call without `prerender` and for a link with no `prerender` value of its own or from a `defaultPreload` object. Steps 3 and 4 then decide whether that preload prerenders.

None of these can turn prerendering on in an outlet that has no `prerender` configured or has `prerender={false}`. A layout's setting counts only when the prerender mounts the layout too: preloading `/foo/asdf` while `/foo` is already on screen or hidden ignores the `/foo` route's setting.

### What happens on click

When the user then navigates to the match that was prerendered, TanStack Router shows the hidden tree instead of mounting a new one. "The same match" means the same `match.id`: the same route, path params, and `loaderDeps`. Other search params may differ.

The navigation can bring newer values than the prerender saw. Search params outside `loaderDeps` may be different, and the loader may have run again. TanStack Router re-renders the prerendered tree with the navigation's params, search params, and loader data in the same React commit that makes it visible. The tree's `useLayoutEffect` and `useEffect` callbacks therefore only ever run with the new values. Loader data is not compared: the prerendered tree is used even if the new loader data is different, exactly like a hidden view the user visited before. From then on, it behaves like any other visited view.

For example, say `/users/$userId` has a `tab` search param that is not in its `loaderDeps`, and the user hovers a link to `/users/1`, which prerenders it:

- Clicking that link shows the prerendered `/users/1` page.
- Clicking a link to `/users/1?tab=posts` instead also shows the prerendered page, because it is the same match. The page renders with `tab=posts` as it becomes visible.
- Clicking a link to `/users/2` mounts `/users/2` normally, because it is a different match. The `/users/1` prerender stays hidden, ready for a later visit, until eviction, `router.invalidate()`, or `router.clearCache()` unmounts it.

Two more rules apply to prerendered views:

- They are shown under `revisit: 'fresh'` too, because the user has not seen them yet. A link with `viewCache="fresh"` prerenders a new view even when the route has a hidden view the user visited, so the click still starts over.
- `router.invalidate()` and `router.clearCache()` unmount hidden prerendered views, like any other hidden view.

## Scoped caching with `<ViewCacheOutlet />`

To cache only the child routes of one layout (such as a tabbed workspace) without enabling caching for the whole router, render `<ViewCacheOutlet />` in that layout instead of `<Outlet />`:

```tsx
import { retainByCount } from '@tanstack/react-router'
import { ViewCacheOutlet } from '@tanstack/react-router/view-cache'

function WorkspaceLayout() {
  return (
    <div className="workspace">
      <TabBar />
      <ViewCacheOutlet
        evict={retainByCount({ maxVisited: 4, maxPreloaded: 2 })}
      />
    </div>
  )
}
```

Switching between the workspace's tabs keeps up to 4 hidden tabs mounted. When the user leaves the workspace layout itself, the layout unmounts as usual (unless a router-wide `createViewCacheOutlet` caches it), and its hidden tabs unmount with it.

`<ViewCacheOutlet />` always uses view caching, whatever `router.options.outlet` is set to. You can therefore use it inside a custom router outlet, for example `outlet: () => <section><ViewCacheOutlet /></section>`.

Without a router-wide `createViewCacheOutlet(...)`, a `<ViewCacheOutlet />` uses the same defaults as `createViewCacheOutlet()`: `revisit: 'reuse'`, every route can be cached, no prerendering, and the shared default limits of 5 visited and 2 prerendered views. If the router does use `createViewCacheOutlet(...)`, that call's `evict`, `revisit`, `defaultViewCache`, and `prerender` options apply to every view cache outlet in the router. A `<ViewCacheOutlet />` takes the same four as props, and each prop overrides its option for the routes that outlet renders. A route's own `viewCache` option still wins over both. A `<ViewCacheOutlet />` with its own `evict` keeps its own count of hidden views.

The `prerender` prop accepts `viewCachePrerender()` or `false`:

- `prerender={viewCachePrerender()}` turns prerendering on for that outlet, even without a router-wide `createViewCacheOutlet`. It replaces the router-wide settings, including `mode`, for that outlet.
- `prerender={false}` turns prerendering off for that outlet.
- Without the prop, the outlet uses the router-wide `prerender`, if there is one.

Don't wrap `<Outlet />` in your own `<Activity>`. `<Outlet />` always renders the current route, so your `<Activity>` would hide the new route and unmount the old one. View cache outlets also give each hidden route the frozen router state described in [Effects and router reads while hidden](#effects-and-router-reads-while-hidden). A hidden tree that reads live router state would re-render with the next route's params and search params, and its effects could run with them when it is shown.

## Cache keys, data loading, and lifecycle

### View identity

Each cached view belongs to one match, identified by `match.id`: the route, its path params, and its `loaderDeps`. This is the same key TanStack Router uses for cached loader data. With [`revisit: 'fresh'`](#revisiting-a-route), one match can have several hidden views.

For example, take this route:

```tsx
export const Route = createFileRoute('/users/$userId')({
  validateSearch: z.object({
    q: z.string().default(''),
    filter: z.string().default(''),
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ params, deps }) => fetchUser(params.userId, deps.q),
  component: UserPage,
})
```

| Navigation                | Same match? | Result                                                                   |
| ------------------------- | ----------- | ------------------------------------------------------------------------ |
| `/users/1` → `/users/2`   | No          | Separate views. Going back to `/users/1` shows its hidden view.          |
| `?q=a` → `?q=b`           | No          | Separate views, because `q` is in `loaderDeps`.                          |
| `?filter=a` → `?filter=b` | Yes         | The visible view updates in place. Component state and input focus stay. |

When a hidden view is shown again with different search params outside `loaderDeps`, it re-renders with the new values in the same commit that makes it visible, so its effects never see the old values. Eviction counts views separately, so `/users/1` and `/users/2` count as two.

Because a new `match.id` means a new view, a text input that writes to a search param in `loaderDeps` (for example with `navigate({ search, replace: true })`) switches to a different view on every keystroke, and the input loses focus. Keep fast-changing input values out of `loaderDeps`: filter in the component, fetch with TanStack Query keyed by the search value, or render the input in a parent layout route.

### Effects and router reads while hidden

When a view is hidden, React runs the cleanup functions of its `useEffect` and `useLayoutEffect` hooks, and runs the effects again when the view is shown.

Router hooks inside a hidden view keep returning the router state from when the view was hidden. That state has router status `'idle'` and keeps each match's status from then. This covers `useRouterState`, `useLocation`, `useMatch`, `useMatches`, `useParams`, `useSearch`, `useLoaderData`, `useLoaderDeps`, `useRouteContext`, and the active state of `<Link>`. Navigations elsewhere in the app therefore do not re-render hidden views. When the view is shown again, it re-renders with the current params, search params, and loader data before its effects run.

`router.latestLocation` is the exception: it is always the current location, even inside a hidden view. By default, `useMatchRoute()` and `<MatchRoute>` match against `router.latestLocation`, so inside a hidden view they match against the live location. A location change does not re-render a hidden view for them; they return the current result the next time the view renders. Pass `pending: false` to match against the frozen location.

Router lifecycle options such as `onEnter`, `onStay`, and `onLeave` run as usual: hiding a view counts as leaving the route, and showing it again counts as entering it. `remountDeps` also works as usual. If it returns a different value when a hidden view is shown again, the route component remounts and loses its state.

### Data cache and TanStack Query

Cached loader data and hidden views have separate limits: `gcTime`, `preloadGcTime`, and `matchCache` limit loader data, and `evict` limits hidden views. Neither limit affects the other. If a route's loader data is dropped while its view is still hidden, going back to the route runs the loader again, and the hidden view re-renders with the new data before it is shown. If a hidden view is unmounted while its loader data is still cached, going back mounts a new view with the cached data, as without view caching.

Routes using TanStack Query need no extra configuration. Hidden components unsubscribe from their queries and stop `refetchInterval` polling, then subscribe again when shown. While no component observes a query, its `gcTime` counts down as usual, so a view that stays hidden longer than `gcTime` can lose its query data. When the user comes back, the view shows the same loading state a freshly mounted view would (such as the Suspense fallback of `useSuspenseQuery` or the pending state of `useQuery`) instead of the dropped data.

### Invalidation and logout

`router.invalidate()` and `router.clearCache()` apply to hidden views as well as to loader data. If your app calls `router.invalidate()` after mutations, pass a `filter`: without one, every hidden view is unmounted and loses its state, such as form drafts.

- `router.invalidate({ filter? })` immediately unmounts matching hidden views. Matching views on screen stay visible while their loaders run again. If the user leaves such a route before its loader finishes (for example, because an auth check in `beforeLoad` redirects to `/login`), the route is not cached.
- `router.clearCache({ filter? })` immediately unmounts matching hidden views and marks matching views on screen so they are not cached when the user leaves them.

For example, after saving a todo, reload only the todo routes:

```tsx
await saveTodo(todo)
await router.invalidate({
  filter: (match) => match.routeId.startsWith('/todos'),
})
```

Use `filter` to drop only some views. It is called with the match of every hidden route, including child routes inside a hidden layout, and unmounting a hidden layout also unmounts its hidden child routes. For example, after deleting a document, remove its hidden editor so going back cannot show the deleted content:

```tsx
router.clearCache({
  filter: (match) =>
    match.routeId === '/editor/$docId' && match.params.docId === deletedId,
})
```

On logout, call `router.clearCache()` before navigating away. The page on screen is then marked as not cacheable, so the navigation unmounts it instead of hiding it, and no hidden view keeps the signed-in user's DOM or component state. If you navigate first, the signed-in page is hidden until `clearCache()` runs.

```tsx
async function logout() {
  await auth.signOut()
  router.clearCache()
  await router.navigate({ to: '/login' })
}
```

### Error routes, blockers, and `<Navigate>`

- A route is not cached when the user leaves it while it is still loading (`pending`), has failed (`error` or `notFound`), or has been invalidated by `router.invalidate()` and not loaded again yet. The same holds after a route error boundary caught a render error in it (including routes with a custom `onCatch` handler), and when it was still suspended and never appeared on screen.
- If a route uses `useBlocker({ withResolver: true })` and is hidden while its prompt is open, the prompt resolves as "stay", so the abandoned navigation cannot run later when the view is shown again. Blockers in the route being left are also released before the destination route's `<Navigate>` runs.
- A cached route that renders `<Navigate>` redirects again when it is shown.

## Duplicate element IDs and hash scrolling

Hidden views stay in the DOM. New views are always added after the existing ones, and the view cache outlet never moves the DOM nodes of existing views, so browsers do not reload `<iframe>` elements. As a result, the same hard-coded `id` can exist in several views at once, and a hidden copy can come before the visible one in the document. For example, if `/users/1` and `/users/2` both render `<h1 id="profile">`, `document.getElementById('profile')` can return the hidden heading.

URL hash navigation still scrolls to the matching element in the visible view and respects `hashScrollIntoView` and scroll restoration, because TanStack Router looks up the hash target among visible elements only.

Other features that rely on IDs are up to the application:

- Use `React.useId()` for `<label htmlFor>`, `aria-labelledby`, `aria-describedby`, `form`, popover targets, and SVG `url(#id)` references.
- Give radio buttons a `name` that is unique per view (for example with `useId()`), so hidden radios are not in the same group as visible ones.
- Avoid CSS `#id` selectors and `document.getElementById()` inside cached routes.
- In Playwright or Testing Library tests, prefer locators that only match visible elements, such as `getByRole()` or `:visible`.

For example, a form in a cached route can build all its IDs from one `useId()`:

```tsx
function ShippingForm() {
  const id = React.useId()
  return (
    <form>
      <label htmlFor={`${id}-street`}>Street</label>
      <input id={`${id}-street`} />
      <label>
        <input type="radio" name={`${id}-speed`} value="standard" /> Standard
      </label>
      <label>
        <input type="radio" name={`${id}-speed`} value="express" /> Express
      </label>
    </form>
  )
}
```

## Known limitations

- Hidden views are still in `document`, so structural CSS selectors (`:first-child`, `:nth-child`, `:only-child`, `* + *`, `:has()`) can match them.
- `<video>` and `<audio>` elements keep playing while hidden unless you pause them in a `useLayoutEffect` cleanup (standard React `<Activity>` behavior):

  ```tsx
  function Trailer() {
    const ref = React.useRef<HTMLVideoElement>(null)
    React.useLayoutEffect(() => {
      const video = ref.current!
      return () => video.pause()
    }, [])
    return <video ref={ref} src="/trailer.mp4" controls />
  }
  ```

- React `<ViewTransition>` cannot animate showing a hidden view, because router store updates run synchronously. Browser view transitions through `defaultViewTransition` still work.
- With SSR and TanStack Start, the server and the client must render the same `<Activity>` structure below each outlet so that `useId()` values and hydration match. `createViewCacheOutlet` and `<ViewCacheOutlet />` do this for you.

## Try the demo

The repository includes demo apps for this feature in `e2e/react-router/view-cache` and `e2e/react-start/view-cache`. They show navigation timings and let you compare the caching configurations against a baseline without view caching. Each project's `README.md` explains how to run it.
