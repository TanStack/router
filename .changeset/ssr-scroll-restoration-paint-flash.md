---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Prevent the top-of-page paint flash when reloading a scrolled SSR page with `scrollRestoration: true`. The inline restoration script now emits early in `<HeadContent>` (or before route content as a fallback) and holds paint while streamed chunks grow to the saved scroll offset.
