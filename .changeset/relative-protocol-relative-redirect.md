---
'@tanstack/start-server-core': patch
---

The 308 redirect for `//`-prefixed request paths now uses a relative `Location` (`/foo?a=1`) instead of an absolute URL built from the server's request origin, so behind a proxy that does not forward the public `Host` header the browser is no longer sent to the internal host.
