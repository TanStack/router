---
'@tanstack/router-ssr-query-core': patch
---

Harden TanStack Router SSR integration with TanStack Query against post-teardown query additions and finite `gcTime` timer leaks by disarming `gcTime` timers on existing queries before clearing, evicting late queries via an idempotent `WeakMap`-tracked `QueryCache` listener without retaining references to TanStack Router, and clearing stale post-teardown eviction listeners (with a development warning) if a `QueryClient` is reused across SSR requests.
