---
'@tanstack/start-plugin-core': patch
---

An import-protection error for a client-only component rendered inside an app's own `ClientOnly` component (not the router's), or as the `fallback` of the router's `<ClientOnly>`, now names where it is rendered and suggests the router's `<ClientOnly fallback={...}>`, as it does for one rendered without a wrapper.
