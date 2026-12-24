---
'@tanstack/router-core': patch
'@tanstack/start-client-core': patch
'@tanstack/start-plugin-core': patch
'@tanstack/start-server-core': patch
'@tanstack/start-static-server-functions': patch
---

Raise the minimum `seroval` version to 1.9.4. When a promise returned by a loader fails before the page's scripts have run, the browser no longer reports it as an uncaught error.
