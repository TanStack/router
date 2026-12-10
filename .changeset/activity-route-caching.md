---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
'@tanstack/eslint-plugin-router': patch
---

Add route UI caching with React `<Activity>`.

- `@tanstack/router-core`: new experimental `matchCache` router option (an eviction callback) and exported `retainByCount({ maxVisited, maxPreloaded })`, plus internal cache lifecycle events (`commit`, published in the same store batch as the presented matches, `preload`, `invalidate` and `clearCache`) for UI adapters.
- Preload triggers: `defaultPreload` and Link `preload` accept the new `'pointerdown'` trigger in React, Solid and Vue, and the `PreloadOption` and `PreloadTrigger` types are exported. Framework adapters can extend `PreloadOption`.
- `@tanstack/react-router`: Link `preload` also accepts `{ data, prerender }`, and `preloadRoute` accepts `prerender`. There is a new `outlet` router option to replace the outlet component, and the experimental `@tanstack/react-router/activity` subpath with `createActivityOutlet()`, `<ActivityOutlet />` and `activityPrerender()`. On React 19.3+ it keeps the UI a navigation leaves mounted in a hidden `<Activity>` and reveals it with its state, DOM and fresh router values. Preloaded routes can also be prerendered ahead of navigation. Routes configure this with the `activity` option, whose predicate receives the route's typed match. Earlier React versions render plain outlets, and apps that do not import the subpath don't change.
- `@tanstack/eslint-plugin-router`: `create-route-property-order` places `activity` after `loader`.
