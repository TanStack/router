---
'@tanstack/react-start-client': patch
---

Keep a deferred `Hydrate` boundary's server HTML when it renders again inside a hidden `Activity` boundary, instead of replacing it with an empty fallback.
