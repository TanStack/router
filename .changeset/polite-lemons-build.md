---
'@tanstack/react-start-client': minor
'@tanstack/react-start': minor
'@tanstack/start-client-core': patch
---

In TanStack Start for React, wrap experimental `<Hydrate>` prefetch callbacks with `prepare` from `@tanstack/react-start/hydration`: change `prefetch={fn}` to `prefetch={prepare(fn)}`. Strategy props such as `prefetch={idle()}` are unchanged.

Hydration waits for returned work even when the trigger fires during layout. Abandoned work can no longer activate a reconnected boundary or report an error to it.
