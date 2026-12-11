---
title: Activity Caching (Experimental)
---

> [!WARNING]
> Activity caching and its related APIs (`createActivityOutlet`, `ActivityOutlet`, `activityPrerender`, `route.activity`, `router.options.outlet`, `matchCache`, `retainByCount`, `'pointerdown'` preloading, and split `{ data, prerender }` preload options) are experimental and may change in minor releases.

When the user leaves a route, React normally unmounts that route's components, and their state and DOM are gone. With activity caching, TanStack Router keeps the route the user left mounted but hidden inside a React [`<Activity>`](https://react.dev/reference/react/Activity) boundary. When the user comes back, it shows that same tree again instead of mounting a new one.

For example, a user types half a comment on `/posts/1`, opens `/settings`, and then clicks back to `/posts/1`. Without activity caching, the comment box is empty again. With activity caching, the draft is still there, along with the scroll position of any scrolling containers on the page.

Activity caching helps when coming back to a route should keep local UI state, such as form drafts, expanded panels, scroll positions inside containers, or loaded `<iframe>` elements. It also helps when mounting a large React tree is slow. It helps less on pages where most of the navigation time is browser layout: `<Activity mode="hidden">` hides the DOM with `display: none !important`, so the browser still has to lay the page out again when it is shown.

## Requirements

Activity caching requires React 19.3 or later and is only available in `@tanstack/react-router`. The `@tanstack/react-router/activity` subpath does not check the React version and has no fallback. React 18, 19.0, and 19.1 have no `<Activity>` export: depending on the bundler, the build reports the missing export or the activity outlet throws React's "Element type is invalid" error when it renders. React 19.2 renders it but has `<Activity>` bugs that 19.3 fixes. The rest of `@tanstack/react-router` keeps working with React 18 and 19 as before.

Import it from the `@tanstack/react-router/activity` subpath. If your app never imports that subpath, none of the activity code ends up in your bundle.

## Setup

Pass `createActivityOutlet()` as the `outlet` option of `createRouter`:

```tsx
import { createRouter } from '@tanstack/react-router'
import { createActivityOutlet } from '@tanstack/react-router/activity'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  outlet: createActivityOutlet(),
})
```

Every `<Outlet />`, including the one in the root route, now keeps the child routes the user leaves mounted but hidden, and shows them again when the user returns. The root route is always on screen and is never hidden itself, so the document shell that SSR and TanStack Start render is unaffected.

Layouts are cached as well, together with their hidden child routes. Say `/foo` is a layout with the child routes `/foo/bar` and `/foo/asdf`, and the user visits `/foo/bar`, then `/xyz`, then `/foo/asdf`:

1. Leaving `/foo/bar` for `/xyz` hides the `/foo` layout, with `/foo/bar` still inside it.
2. Going to `/foo/asdf` shows the hidden `/foo` layout again with its state and DOM, and mounts `/foo/asdf` inside it.
3. `/foo/bar` stays hidden inside the layout, ready for when the user goes back to it.

## Per-route overrides

By default, every route can be cached (`defaultActivity: true`). Use the `activity` route option to change that for a single route. It accepts `false`, `true`, a function, or an object. A function receives the route's typed match (`params`, `search`, `context`, and `loaderData`) and returns whether that match may be cached. It runs when the user leaves the route, with the match as it was on screen, and when a prerender would mount the route, with the preloaded match:

```tsx
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

// Never keep this route mounted after leaving it (for example, checkout or payment screens)
export const CheckoutRoute = createFileRoute('/checkout')({
  activity: false,
  component: CheckoutPage,
})

// Keep the editor mounted unless the URL has `?ephemeral=true`
export const EditorRoute = createFileRoute('/editor/$docId')({
  validateSearch: z.object({ ephemeral: z.boolean().default(false) }),
  activity: (match) => !match.search.ephemeral,
  component: EditorPage,
})

// Change how this route is restored and prerendered
export const DashboardRoute = createFileRoute('/dashboard')({
  activity: { restore: 'history', prerender: true },
  component: DashboardPage,
})
```

The object form has these keys:

- `enabled` is `true`, `false`, or a function like the ones above. `activity: true` and `activity: (match) => ...` are short for `activity: { enabled: true }` and `activity: { enabled: (match) => ... }`. Without `enabled`, the outlet's `defaultActivity` decides whether the route is cached.
- `restore` overrides the outlet's [restore mode](#restore-modes) for this route.
- `prerender: true` asks for the route to be [prerendered](#prerendering-ahead-of-navigation), and `prerender: false` never prerenders it (see [Which setting wins](#which-setting-wins)). Neither changes whether the route is cached after a visit.

To cache only the routes that ask for it, set `defaultActivity: false` on `createActivityOutlet`. Then only routes with `activity: true`, a function that returns `true`, or an object with such an `enabled` are cached:

```tsx
const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    defaultActivity: false,
  }),
})

// Under defaultActivity: false, this route also needs enabled: true
export const DashboardRoute = createFileRoute('/dashboard')({
  activity: { enabled: true, prerender: true },
  component: DashboardPage,
})
```

A layout that is not cached takes its child routes with it. When the user leaves a layout, the layout and every child route inside it are unmounted unless the layout itself can be cached. To keep a board inside `/workspace` cached under `defaultActivity: false`, opt in both routes:

```tsx
export const WorkspaceRoute = createFileRoute('/workspace')({
  activity: true,
  component: WorkspaceLayout,
})

export const BoardRoute = createFileRoute('/workspace/board')({
  activity: true,
  component: BoardPage,
})
```

## Restore modes

The `restore` option decides which navigations show a hidden view again:

- `'always'` (default) shows the hidden view on any navigation to it: link clicks, `router.navigate()`, and the browser's back and forward buttons.
- `'history'` shows the hidden view only when the user goes back or forward (browser buttons, `history.back()`, `history.go()`) to the history entry where the view was hidden. Any other navigation to the route, such as a link click, `router.navigate()`, or a back/forward to a different history entry, mounts a fresh view and discards the hidden one.

```tsx
const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    restore: 'history',
  }),
})
```

For example, with `restore: 'history'`, a user scrolls down `/inbox`, opens a message, and presses the browser's Back button: the inbox is shown exactly as they left it. If they click the "Inbox" link in the sidebar instead, they get a fresh inbox at the top.

You can override `restore` on a single route with `activity: { restore: 'always' }` or `activity: { restore: 'history' }`.

[Prerendered views](#prerendering-ahead-of-navigation) are an exception: they are shown even under `'history'`, because they have not been shown in any history entry yet. Once the user has seen a prerendered view and leaves it, it is hidden at that history entry like any other view: under `'history'`, Back restores it and a link to it mounts a fresh view.

## Eviction

Each hidden view keeps its React components and DOM nodes in memory, so `createActivityOutlet` limits how many stay mounted. By default it keeps up to 5 views the user visited and up to 2 [prerendered](#prerendering-ahead-of-navigation) views. That is the same as passing:

```tsx
import { createRouter, retainByCount } from '@tanstack/react-router'
import { createActivityOutlet } from '@tanstack/react-router/activity'

const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
    evict: retainByCount({ maxVisited: 5, maxPreloaded: 2 }),
  }),
})
```

`maxPreloaded` counts prerendered views: across TanStack Router, a "preloaded" match is one that a preload loaded and the user has not visited since, and for activity caching that is a prerendered view. Pass `Infinity` for a cap you don't want to limit. When there are more hidden views than the caps allow, the ones hidden or prerendered longest ago are unmounted. Preloading a view that is already hidden does not move it up in this order.

Hidden views are counted per `evict` function. All outlets without their own `evict` use the same function, from `createActivityOutlet({ evict })` or the default, so they share one count. An [`<ActivityOutlet evict={...}>`](../api/router/activityOutletComponent.md) has its own count, unless another outlet passes the same function object. To share a count between two outlets, create the function once outside the components:

```tsx
// Both panels together keep at most 3 visited and 1 prerendered hidden view
const panelEvict = retainByCount({ maxVisited: 3, maxPreloaded: 1 })

function LeftPanel() {
  return <ActivityOutlet evict={panelEvict} />
}

function RightPanel() {
  return <ActivityOutlet evict={panelEvict} />
}
```

Calling `retainByCount(...)` inside a component, as in the [scoped caching example](#scoped-caching-with-activityoutlet-), creates a new function on every render. That is fine for a single outlet: the outlet counts all its hidden views with the function from its latest render, so nothing is reset.

For full control, pass your own function as `evict` (a `CacheEvictFn`). It receives one match per hidden view, newest first (most recently hidden or prerendered), and returns the matches whose views should be unmounted. In development, TanStack Router warns when it returns a match it was not given:

- Each match is the top-most route of a hidden view. A hidden layout counts as one view, and unmounting it also unmounts the hidden child views inside it. A child route hidden inside a layout that is still on screen, such as `/foo/bar` while the user is on `/foo/asdf`, is a view of its own. A `routeId` check in this function therefore only sees these top-most matches. To keep a route from ever being cached, use [`activity: false`](#per-route-overrides) instead.
- Routes currently on screen are never passed.
- `match.preload` is `true` for prerendered views and `false` for views the user visited.

The function runs after each navigation and after each prerender. There are no background timers. This example never keeps `/heavy` hidden, and keeps at most 3 other visited views and 1 prerendered view:

```tsx
const router = createRouter({
  routeTree,
  outlet: createActivityOutlet({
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
outlet: createActivityOutlet({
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

`retainByCount` and custom functions also work with the router's `matchCache` option, which limits cached loader data rather than hidden views. See [Data cache and TanStack Query](#data-cache-and-tanstack-query).

## Prerendering ahead of navigation

[Preloading](./preloading.md) runs a route's loaders before the user clicks a link. Prerendering goes one step further: it also renders the route's components in a hidden `<Activity>`, so when the user clicks, React only has to show a tree that already exists. To enable it, pass `activityPrerender()` to `createActivityOutlet`:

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

Without the `prerender` option, preloading only loads data and nothing is rendered ahead of time.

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
- While `prerender` is unset, preloads started by the `data` trigger may also render the hidden UI. The routes and `activityPrerender({ mode })` decide (see [Which setting wins](#which-setting-wins)).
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
| `<Link to="/a" preload={{ prerender: 'intent' }}>` | Loads data and prerenders            | Nothing (already done)    |
| `<Link to="/a" preload={false}>`                   | Nothing                              | Nothing                   |

With `defaultPreload: 'intent'` instead, `prerender` stays unset unless a link sets it, and [the routes and the default decide](#which-setting-wins):

| Link                                                    | Hover, focus, or touch                         | Press                     |
| ------------------------------------------------------- | ---------------------------------------------- | ------------------------- |
| `<Link to="/a">`                                        | Loads data, and prerenders if the routes allow | Nothing (already done)    |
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

1. The routes saying no. If any route the prerender would mount cannot be cached (`activity: false`, a function that returns `false`, or no `activity` or `enabled` under `defaultActivity: false`) or has `activity: { prerender: false }`, nothing is prerendered. This includes child routes below a preloaded layout.
2. The link or call, if it has a `prerender` value. For a link with a `prerender` trigger (its own or one inherited from a `defaultPreload` object), a preload started by that trigger prerenders and any other preload does not. `prerender: false` never prerenders. For `router.preloadRoute({ prerender })`, `true` prerenders and `false` does not.
3. The routes saying yes: `activity: { prerender: true }` on any route the prerender would mount, for example on a layout whose child routes leave `prerender` unset.
4. The mode: `activityPrerender({ mode })`. With `'opt-out'` (the default), the preload prerenders. With `'opt-in'`, it does not, so only routes with `activity: { prerender: true }`, links with a `prerender` trigger, and `router.preloadRoute({ prerender: true })` calls prerender.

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

- They are shown even when `restore: 'history'` is set, because they do not belong to a history entry.
- `router.invalidate()` and `router.clearCache()` unmount hidden prerendered views, like any other hidden view.

## Scoped caching with `<ActivityOutlet />`

To cache only the child routes of one layout (such as a tabbed workspace) without enabling caching for the whole router, render `<ActivityOutlet />` in that layout instead of `<Outlet />`:

```tsx
import { retainByCount } from '@tanstack/react-router'
import { ActivityOutlet } from '@tanstack/react-router/activity'

function WorkspaceLayout() {
  return (
    <div className="workspace">
      <TabBar />
      <ActivityOutlet
        evict={retainByCount({ maxVisited: 4, maxPreloaded: 2 })}
      />
    </div>
  )
}
```

Switching between the workspace's tabs keeps up to 4 hidden tabs mounted. When the user leaves the workspace layout itself, the layout unmounts as usual (unless a router-wide `createActivityOutlet` caches it), and its hidden tabs unmount with it.

`<ActivityOutlet />` always uses activity caching, whatever `router.options.outlet` is set to. You can therefore use it inside a custom router outlet, for example `outlet: () => <section><ActivityOutlet /></section>`.

Without a router-wide `createActivityOutlet(...)`, an `<ActivityOutlet />` uses the same defaults as `createActivityOutlet()`: `restore: 'always'`, every route can be cached, no prerendering, and the shared default limits of 5 visited and 2 prerendered views. If the router does use `createActivityOutlet(...)`, that call's `evict`, `restore`, `defaultActivity`, and `prerender` options apply to every activity outlet in the router. An `<ActivityOutlet />` takes the same four as props, and each prop overrides its option for the routes that outlet renders. A route's own `activity` option still wins over both. An `<ActivityOutlet />` with its own `evict` keeps its own count of hidden views.

`<ActivityOutlet />` also takes a `prerender` prop:

- `prerender={activityPrerender()}` turns prerendering on for that outlet, even without a router-wide `createActivityOutlet`. It replaces the router-wide settings, including `mode`, for that outlet.
- `prerender={false}` turns prerendering off for that outlet.
- Without the prop, the outlet uses the router-wide `prerender`, if there is one.

Don't wrap `<Outlet />` in your own `<Activity>`. `<Outlet />` always renders the current route, so your `<Activity>` would hide the new route rather than keep the old one. Activity outlets also give each hidden route the frozen router state described in [Effects and router reads while hidden](#effects-and-router-reads-while-hidden). A hidden tree that reads live router state would re-render with the next route's params and search params, and its effects could run with them when it is shown.

## Cache keys, data loading, and lifecycle

### View identity

Each cached view belongs to one match, identified by `match.id`: the route, its path params, and its `loaderDeps`. This is the same key TanStack Router uses for cached loader data.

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

When a hidden view is shown again with different search params outside `loaderDeps`, it re-renders with the new values in the same commit that makes it visible, so its effects never see the old values.

Eviction counts views, so `/users/1` and `/users/2` count as two.

Because a new `match.id` means a new view, a text input that writes to a search param in `loaderDeps` (for example with `navigate({ search, replace: true })`) switches to a different view on every keystroke, and the input loses focus. Keep fast-changing input values out of `loaderDeps`: filter in the component, fetch with TanStack Query keyed by the search value, or render the input in a parent layout route.

### Effects and router reads while hidden

When a view is hidden, React runs the cleanup functions of its `useEffect` and `useLayoutEffect` hooks, and runs the effects again when the view is shown.

Router hooks inside a hidden view keep returning the router state from when the view was hidden. That state has router status `'idle'` and keeps each match's status from then. This covers `useRouterState`, `useLocation`, `useMatch`, `useMatches`, `useParams`, `useSearch`, `useLoaderData`, `useLoaderDeps`, `useRouteContext`, and the active state of `<Link>`. Navigations elsewhere in the app therefore do not re-render hidden views. When the view is shown again, it re-renders with the current params, search params, and loader data before its effects run.

`router.latestLocation` is the exception: it is always the current location, even inside a hidden view. By default, `useMatchRoute()` and `<MatchRoute>` match against it, so inside a hidden view they match against the current location, not the frozen one. A location change does not re-render a hidden view for them; they return the current result the next time the view renders. With `pending: false`, they match against the frozen location instead.

Router lifecycle options such as `onEnter`, `onStay`, and `onLeave` run as usual: hiding a view counts as leaving the route, and showing it again counts as entering it. `remountDeps` also works as usual. If it returns a different value when a hidden view is shown again, the route component remounts and loses its state.

### Data cache and TanStack Query

Cached loader data and hidden views have separate limits: `gcTime`, `preloadGcTime`, and `matchCache` limit loader data, and `evict` limits hidden views. Neither limit affects the other. If a route's loader data is dropped while its view is still hidden, going back to the route runs the loader again, and the hidden view re-renders with the new data before it is shown. If a hidden view is unmounted while its loader data is still cached, going back mounts a new view with the cached data, as without activity caching.

Routes using TanStack Query need no extra configuration. Hidden components unsubscribe from their queries and stop `refetchInterval` polling, then subscribe again when shown. While no component observes a query, its `gcTime` counts down as usual, so a view that stays hidden longer than `gcTime` can lose its query data. When the user comes back, the view shows what a freshly mounted view would show while the query is fetched again, such as the Suspense fallback of `useSuspenseQuery` or the pending state of `useQuery`. It never shows the dropped data.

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

Hidden views stay in the DOM. New views are always added after the existing ones, and the activity outlet never moves the DOM nodes of existing views, so browsers do not reload `<iframe>` elements. As a result, the same hard-coded `id` can exist in several views at once, and a hidden copy can come before the visible one in the document. For example, if `/users/1` and `/users/2` both render `<h1 id="profile">`, `document.getElementById('profile')` can return the hidden heading.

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
- With SSR and TanStack Start, the server and the client must render the same `<Activity>` structure below each outlet so that `useId()` values and hydration match. `createActivityOutlet` and `<ActivityOutlet />` do this for you.

## Try the demo

The repository includes demo apps in `e2e/react-router/activity-caching` and `e2e/react-start/activity-caching`.

From `e2e/react-router/activity-caching`, start any variant:

```sh
pnpm dev:default       # createActivityOutlet() + activityPrerender(), restore: 'always'
pnpm dev:cold          # Classic Outlet baseline without <Activity>
pnpm dev:history       # restore: 'history' (back/forward only)
pnpm dev:opt-in        # defaultActivity: false + activityPrerender({ mode: 'opt-in' })
pnpm dev:custom-evict  # Custom evict callback + matchCache caps + TanStack Query gcTime: 0
```

The app shows a telemetry panel with:

- click-to-paint, click-to-ready, and commit timings (click-to-ready is when the dashboard content, including Suspense data, has painted; it is also logged to the console),
- mount and effect counts, the number of live DOM nodes, and the number of cached loader entries,
- a switcher to change the variant at runtime,
- an A/B navigation loop that targets `/heavy` (500, 1500, or 5000 DOM nodes) or the `/expensive` dashboard, reporting the median click-to-ready.

The `/expensive` route (the "Dashboard" link in the sidebar) measures React rendering cost. Its preset links and search params turn each cost on or off (`0` disables it):

- `components` (default `3000`): components that use hooks and context and render only text.
- `rows` (default `50000`): rows generated, filtered, sorted, and aggregated during render, shown in a chart and a table with filter, sort, zoom, and scroll state.
- `fetchMs` (default `300`): the delay of a `useSuspenseQuery` that fetches on mount, without a route loader.

To benchmark, build the app for one variant, run the benchmark against that build, and repeat for every variant you want to compare. `bench:e2e` measures the variant in `VITE_ACTIVITY_VARIANT` (`default` when unset) and writes `benchmark-results/<variant>.json`. `bench:report` then prints a Markdown table that compares every variant with results against `cold`:

```sh
for variant in cold default history opt-in custom-evict; do
  VITE_ACTIVITY_VARIANT=$variant pnpm vite build
  VITE_ACTIVITY_VARIANT=$variant pnpm bench:e2e
done
pnpm bench:report
```

The scenarios include revisiting the dashboard with each cost, the browser Back button, and first visits with hover and click plus prerendering. Each scenario runs at 1x and 4x CPU throttling, 7 rounds each by default. Set `BENCH_ROUNDS` to change the number of rounds.

For the TanStack Start SSR demo, run `pnpm dev:default` or `pnpm dev:cold` from `e2e/react-start/activity-caching`.
