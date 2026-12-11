---
'@tanstack/router-core': patch
---

Run scroll restoration when a route's `pendingComponent` renders so pending UI (such as full-page skeleton loaders) receives the destination's scroll position instead of inheriting the previous page's scroll offset, while preserving manual scrolling during pending skeletons and protecting the previous route's saved scroll cache.
