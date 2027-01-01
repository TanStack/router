---
'@tanstack/router-core': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Hydrate the URL that produced the server-rendered document before loading the current browser URL. This prevents hydration mismatches when static hosts serve a prerendered `404.html` for unknown paths.
