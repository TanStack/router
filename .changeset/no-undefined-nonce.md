---
'@tanstack/solid-router': patch
---

Solid Router no longer prints `nonce="undefined"` and `crossOrigin="undefined"` on tags in the head. Browsers read the second one as `anonymous` and blocked CSS from another origin without CORS headers. If `ssr.nonce` isn't set, tags keep the `nonce` from the route's `head`.
