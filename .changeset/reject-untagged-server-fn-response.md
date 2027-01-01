---
'@tanstack/start-client-core': patch
---

Reject server function calls whose untagged 2xx response is not JSON (e.g. a proxy or bot-challenge page) instead of resolving with the raw `Response`.
