---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Dehydrate SSR manifest route keys with the same non-path encoding as match ids, so route ids like `/{-$locale}/gallery` no longer appear as crawlable URLs in the SSR payload. Client manifest lookups resolve raw route ids to the dehydrated keys.
