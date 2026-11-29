---
'@tanstack/start-plugin-core': patch
---

An import-protection error for a client-only component rendered inside an app's own `ClientOnly` component (not the router's) now suggests the router's `<ClientOnly fallback={...}>`, as it does for one rendered without a wrapper.
