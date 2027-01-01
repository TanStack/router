---
'@tanstack/vue-router': patch
---

A request that a component starts, for example in `onMounted`, can fail after the user has left the page. Its `notFound()` or its error no longer replaces the page that is on screen now. The error goes to `app.config.errorHandler`, a late `notFound()` has no effect.
