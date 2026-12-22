---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': minor
'@tanstack/vue-router': minor
'@tanstack/start-client-core': patch
'@tanstack/start-server-core': patch
---

Load routes and build links with less code and less work. The router matches a location once for loading and for links, parses every history entry once and keeps the visible matches in one list.

Fixes:

- A masked navigation keeps the complete hash of its real location, and a `rewrite.output` that returns a new URL no longer rewrites that location twice.
- `await router.navigate()` settles when `onEnter`, `onStay` or `onLeave` throws. `await router.load()` no longer waits for a navigation that starts after the load is done.
- A navigation or preload that was replaced or canceled calls no further `context`, `beforeLoad` or `loader` and imports no further files.
- The target of a `redirect()` reuses a loader that the redirecting navigation still runs, for example the loader of a shared layout.
- A `beforeLoad` that returns synchronously does not show the pending component. A layout that is on screen stays there while a newer navigation runs its `beforeLoad` again. A second navigation to the same page keeps the pending component of that page and shows the latest search in it.
- A custom `stringifySearch` may return text that is not encoded, for example `?q=café`. The server used to redirect such a URL to itself without end, and a second click on the same link added a second history entry.
- `viewTransition: { types: () => false }` skips the transition in browsers without support for transition types, too.
- `router.navigate()` or `router.invalidate()` during hydration no longer shows the page twice. The app is mounted when the new load is done.

Changes:

- `router.invalidate()` and loading the current URL again keep the same `location` object, so components that only read the location do not render again.
- `useMatch` in React and Solid runs `select` when its own match changes, not when another route starts or ends loading.
- A page that is on screen no longer makes room for its pending component when newer data for it was only preloaded, for example by hovering a link to it.
- `router.preloadRoute()` resolves only after its running loaders have settled, also when the preload is canceled. It rejects when its location cannot be matched, like `router.navigate()`.
- `href` wins over `to` in `navigate({ href, to, reloadDocument: true })`, like in every other navigation.
- A `validateSearch` object with neither `parse` nor `~standard` is a search validation error. It used to be ignored.
- The history state of a masked navigation stores the real location as `__tempLocation: { href, state }`.

Removed or changed internals:

- `RouterStores` has no `ids`, `getMatchStore()` and stores per route any more. `matches` and `published` are plain list stores, and `byRoute` is a `Map` of matches that only exists on the server.
- `router.emit()` takes the event type and the navigation info, and `router.startViewTransition()` takes the navigation info as its second argument.
- `router.buildAndCommitLocation()` is gone. Use `router.navigate()`.
- `getInitialRouterState()` and the `publicHref` navigation option are gone.
