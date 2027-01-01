---
'@tanstack/router-core': major
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
'@tanstack/start-client-core': patch
'@tanstack/start-server-core': patch
---

Load routes and build links with less code and less work. The router matches a location once for loading and for links, and keeps the visible matches in one list.

Fixes:

- A masked navigation keeps the complete hash of its real location, and a `rewrite.output` that returns a new URL no longer rewrites that location twice.
- `await router.navigate()` settles when `onEnter`, `onStay` or `onLeave` throws. `await router.load()` no longer waits for a navigation that starts after the load is done.
- A navigation or preload that was replaced or canceled calls no further `context`, `beforeLoad` or `loader` and imports no further files.
- The target of a `redirect()` reuses a loader that the redirecting navigation still runs, for example the loader of a shared layout.
- When a second click on the same link takes over a loader that already runs, its `parentMatchPromise` resolves with the data of the parent. It used to resolve with a parent that has no data.
- A `beforeLoad` that returns synchronously does not show the pending component. The pending component that appears for the loader of the route gets the context that `beforeLoad` returned. A layout that is on screen stays there while a newer navigation runs its `beforeLoad` again. A second navigation to the same page keeps the pending component of that page and shows the latest search in it.
- A custom `stringifySearch` may return text that is not encoded, for example `?q=café`. The server used to redirect such a URL to itself without end, and a second click on the same link added a second history entry.
- A `search` updater that changes its argument, for example `(prev) => { delete prev.page; return prev }`, no longer changes the other links of the page. A `loaderDeps` function that does so no longer changes the search of the page.
- After a navigation, `search.hasOwnProperty()` no longer throws. When `validateSearch` returns new arrays or objects, as Zod does, `useSearch()` could return an object without a prototype.
- A `__proto__` key in the URL stays data in `loaderDeps: ({ search }) => ({ ...search })`. After a navigation it could become the prototype of the object that the loader gets.
- `viewTransition: { types: () => false }` skips the transition in browsers without support for transition types, too.
- `router.navigate()` or `router.invalidate()` during hydration no longer shows the page twice. The app is mounted when the new load is done.
- An app that is mounted after `router.load()`, mounted again, or shown again by React's `<Activity>`, opens the history entry of that moment. A change of the URL while it was not mounted, for example with the Back button, used to be lost.
- A page with `ssr: false` or `ssr: 'data-only'` no longer keeps its pending component for good when a load was done before the app is hydrated, for example because an auth client called `router.invalidate()`.

Changes:

- `useMatch` in React and Solid runs `select` when its own match changes, not when another route starts or ends loading.
- A page that is on screen no longer makes room for its pending component when newer data for it was only preloaded, for example by hovering a link to it.
- `router.preloadRoute()` waits for the loaders of its page even when the preload is canceled. It rejects when its location cannot be matched, like `router.navigate()`.
- Arrays and objects inside the `prev` of a search updater belong to the page on screen, also with a schema library such as Zod. An updater that changes them in place (`prev.tags.push(tag)`) changes the URL but not the page. Return new ones: `{ ...prev, tags: [...prev.tags, tag] }`.
- `href` wins over `to` in `navigate({ href, to, reloadDocument: true })`, like in every other navigation.
- A `validateSearch` object with neither `parse` nor `~standard` is a search validation error. It used to be ignored.

Removed or changed internals:

- `RouterStores` has no `ids`, `getMatchStore()` and stores per route any more. `matches` and `published` are plain list stores, and `byRoute` is a `Map` of matches that only exists on the server.
- `router.buildAndCommitLocation()` is gone. Use `router.navigate()`.
- `getInitialRouterState()` and the `publicHref` navigation option are gone.
