---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Dehydrate SSR manifest route keys with a collision-free non-path encoding, so route ids like `/{-$locale}/gallery` no longer appear as crawlable URLs in the SSR payload, and distinct route ids (e.g. `/a#b` vs `/a/b`) never share a manifest entry. Client manifest lookups resolve raw route ids to the encoded keys.
