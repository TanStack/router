---
'@tanstack/router-core': patch
---

Keep a healthy parent layout mounted when it handles a child's `beforeLoad` or `loader` failure. The fallback renders in the parent's outlet unless a `notFound()` explicitly targets that non-root parent. A route handling its own failure is replaced, including the root. In TanStack Start, move document markup into `shellComponent` and return only content from both fallbacks.
