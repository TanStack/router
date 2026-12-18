---
'@tanstack/react-router': patch
'@tanstack/react-start-client': patch
'@tanstack/start-client-core': patch
'@tanstack/solid-start-client': patch
---

Keep calling `use()` after lazy route components and TanStack Start `<Hydrate>` gates resolve, and keep `<Hydrate>` gates resolvable when React reconnects their effects.
