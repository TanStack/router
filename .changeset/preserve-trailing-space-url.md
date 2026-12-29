---
'@tanstack/router-core': patch
---

Preserve trailing spaces in URL paths during SSR normalization (`getNormalizedURL`), location parsing (`parseLocation`), and location building (`buildLocation`) with a `basepath` or `rewrite`.
