---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

A URL can contain a `$`. Opening or reloading `/stocks/$AAPL` no longer leads to `/stocks/undefined`, neither on the server nor in the browser, and `navigate({ href: '/stocks/$AAPL' })` goes to that page. `$` only marks a param in `to`.

`matchRoute` no longer builds the `mask` of link options that it gets. It also accepts a path in its encoded form: on `/posts/a%20b`, `matchRoute({ to: window.location.pathname })` used to be `false`.
