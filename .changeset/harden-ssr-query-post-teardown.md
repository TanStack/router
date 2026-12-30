---
'@tanstack/router-ssr-query-core': patch
---

Harden TanStack Router SSR integration with TanStack Query against post-teardown query additions and finite `gcTime` timer leaks by disarming `gcTime` timers on existing queries before clearing, evicting late queries via a minimal post-teardown `QueryCache` listener that retains no reference to TanStack Router, and preserving fallback cleanup when an earlier `QueryCache` subscriber throws during late dehydration.
