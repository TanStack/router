---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Keep a literal `$` in the URL when checking the canonical location: a request for `/$name` no longer redirects to `/undefined`, on the server or on mount.
