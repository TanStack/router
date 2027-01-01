---
'@tanstack/solid-start-client': patch
---

In Solid, `<Hydrate>` boundaries with `load()`, or with a `condition()` that is already true, hydrate with the default `split`. Before, they stayed static, and in development the page failed with a hydration mismatch.
