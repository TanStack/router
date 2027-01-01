---
'@tanstack/router-core': patch
---

Fail the request when a route's `headers` option throws or rejects, instead of sending the page without its headers. When `head` or `scripts` fails, the page now keeps its headers.
