---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
'@tanstack/react-start-client': patch
'@tanstack/solid-start-client': patch
'@tanstack/vue-start-client': patch
---

Keep a page that is left while it hydrates from touching the next page's hydration data. In WebKit, promise callbacks of the page that was left can run after the next page's first script, with `window` and `self` already pointing to the next page, so the end of the old page's hydration could mark the next page's `$_TSR` as hydrated or delete it before the next page hydrates.
