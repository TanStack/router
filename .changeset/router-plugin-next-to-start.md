---
'@tanstack/router-plugin': patch
---

A Vite app that registers `tanstackRouter()` next to `tanstackStart()` fails with an error saying to remove `tanstackRouter()` (Start already includes it), instead of a `MISSING_EXPORT` build error.
