---
'@tanstack/start-plugin-core': patch
---

Prerendering with Vite no longer fails with `ECONNREFUSED` in Docker containers without IPv6 or on busy machines. The preview server usually listens on `::1`, while requests to `localhost` could go to `127.0.0.1`. They now go to `[::1]` directly, which is also the host your app sees while prerendering.
