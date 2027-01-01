---
'@tanstack/router-core': patch
---

Build and parse locations with less code.

- A destination without path params no longer calls a `params` updater or the `params.stringify` functions of its routes. Nothing used their result.
- `router.update({ protocolAllowlist: undefined })` goes back to the default protocols. It used to block every absolute URL in links, redirects and `navigate({ href })`. `router.options.protocolAllowlist` only holds a list that you have set.
- A `search` or `state` updater that returns nothing leads to an empty object. `navigate({ state: () => {} })` to the current page used to throw.
- `search: undefined` in the options of a route no longer switches off its deprecated `preSearchFilters` and `postSearchFilters`.
- An app on a custom scheme, for example in Tauri or Capacitor, can have a `basepath` or a `rewrite`. Its own URLs counted as those of another site, so the first page did not load and links were blocked.
