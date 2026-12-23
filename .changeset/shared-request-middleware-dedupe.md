---
'@tanstack/start-server-core': patch
---

Deduplicate shared middleware across global request, matched route, and handler layers so each request middleware runs once per request.
