---
'@tanstack/router-core': patch
---

Skip structural sharing (`replaceEqualDeep` / `nullReplaceEqualDeep`) in `parseLocation` and `matchRoutes` when `router.isServer` is true during development SSR, matching production SSR behavior.
