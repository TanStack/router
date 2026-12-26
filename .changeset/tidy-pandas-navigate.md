---
'@tanstack/router-core': patch
---

Fix navigating to `/` from a route named like the `basepath` doing nothing. `commitLocation` compared the current in-app href with the next public href, so `/app` and `/app/` looked like the same location.
