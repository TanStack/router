---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/react-start-client': patch
'@tanstack/start-client-core': patch
'@tanstack/react-start': patch
---

Add experimental React Link and Hydrate triggers, separate code and full preload schedules with optional `preloadPlan` preparation, loader `preloadTrigger` factory identity, and `preloadRouteCode` and `lazyFn(...).preload()` for warming modules without executing loaders.
