---
'@tanstack/router-core': patch
---

Skip `params.parse` calls on route branches that cannot outrank an exact match.
