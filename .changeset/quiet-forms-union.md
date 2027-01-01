---
'@tanstack/start-client-core': patch
---

Accept a POST server function validator whose input is a union of `FormData` and a serializable object. Each member of the union is now checked on its own, so a non-serializable member is still rejected.
