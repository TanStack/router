---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Keep layouts and error boundaries stable while an asynchronous `beforeLoad` or loader is fetching. `useMatch`, `useMatches` and router state still expose progress. Synchronous guards no longer publish a transient fetching phase.
