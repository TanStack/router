---
'@tanstack/start-static-server-functions': patch
---

Fix static server functions that returned the result of another input. Inputs such as `'docs/intro'` and `'docs-intro'`, or two different `Map`s, shared one cache file. `bigint` inputs no longer fail the build.
