---
'@tanstack/router-core': patch
---

Let `matchRoute`, `useMatchRoute` and `<MatchRoute>` recognize the current page while other search params of it load. With `retainSearchParams`, `search: true` or a search updater, they compared the search params of the next page with those of the current one.
