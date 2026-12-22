---
'@tanstack/react-router': patch
'@tanstack/react-start-client': patch
---

Reduce React hydration work by reading the existing startup promise directly in `RouterClient` and `StartClient`.
