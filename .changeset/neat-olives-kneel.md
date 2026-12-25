---
'@tanstack/router-core': patch
---

Skip creating a validator input when a route has no `validateSearch`. Each match still receives its own search object.
