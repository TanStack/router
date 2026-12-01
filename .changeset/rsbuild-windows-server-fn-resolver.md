---
'@tanstack/start-plugin-core': patch
---

Rsbuild on Windows, or with a `#` in the app's path: the server function resolver and the Start manifest are built again when their content changes, so a server function only server code calls no longer throws `Server function info not found` during SSR (#9038).
