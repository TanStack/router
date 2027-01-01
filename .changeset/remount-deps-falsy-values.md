---
'@tanstack/react-router': patch
---

Remount the route component when `remountDeps` changes between falsy values such as `0`, `false`, `""` and `undefined`.
