---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
'@tanstack/eslint-plugin-router': patch
---

Add experimental route UI caching with React `<Activity>`.

- `@tanstack/router-core`: new `matchCache` router option, a function that decides which off-screen loader matches to drop, and a `retainByCount({ maxVisited, maxPreloaded })` helper for it. Internal cache lifecycle events (`commit`, `preload`, `invalidate`, and `clearCache`) let UI adapters follow the cache. Framework adapters can extend navigation options through `NavigateOptionsExtensions`. The `commit` event fires in the same store batch that publishes the new matches.
- Preloading: `defaultPreload` and Link `preload` accept a new `'pointerdown'` trigger in React, Solid, and Vue. The `PreloadOption` and `PreloadTrigger` types are exported, and framework adapters can extend `PreloadOption`.
- `@tanstack/react-router`: once the app imports `@tanstack/react-router/view-cache`, `defaultPreload` and Link `preload` also accept `{ data, prerender }`, and `preloadRoute` accepts `prerender`. A Link `preload` trigger string or object takes any key it leaves out from a `defaultPreload` object, so `preload="viewport"` changes only the `data` trigger. A route's `viewCache: { prerender: false }` blocks every prerender of that route. A new `outlet` router option replaces the component every `<Outlet />` renders. The new `@tanstack/react-router/view-cache` subpath exports `createViewCacheOutlet()`, `<ViewCacheOutlet />`, and `viewCachePrerender()`. With React 19.3+, they keep the UI of a route the user leaves mounted in a hidden `<Activity>` and show it again with its state and DOM, re-rendered with the current router values. They can also render preloaded routes before the user navigates. Routes opt in or out with the `viewCache` option: a boolean, `{ revisit, prerender }`, or a function that receives the route's typed match and returns either. Back and forward always show the view of the target history entry if it is still cached. `revisit: 'reuse' | 'fresh'` on the outlet or route, or a navigation's `viewCache` option on `<Link>`, `navigate()`, `<Navigate>`, `redirect()`, or `linkOptions()`, decides whether push and `replace` navigations show the most recently hidden view or mount a new one. Apps that don't import the subpath are unaffected.
- `@tanstack/eslint-plugin-router`: `create-route-property-order` places `viewCache` after `loader`.
