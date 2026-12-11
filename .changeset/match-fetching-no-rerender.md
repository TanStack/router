---
'@tanstack/react-router': patch
---

Avoid re-rendering the route tree when only `match.isFetching` changes. Staying routes with `beforeLoad` or background loaders no longer cause extra synchronous React commits during navigation. `useMatch({ select: (match) => match.isFetching })` still observes every change.
