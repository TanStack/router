---
'@tanstack/router-core': patch
---

Ensure pending `ssr: false` not-found boundary matches are not committed during hydration so client `beforeLoad` and `loader` run on unmatched URLs.
