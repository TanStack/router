---
'@tanstack/start-server-core': patch
'@tanstack/start-plugin-core': patch
---

Prerender a real shell in SPA mode when the server runs in another runtime, for example in `workerd` with Cloudflare's Vite plugin. The server only accepted the request for a shell when it saw an environment variable of the build. Without it, `_shell.html` had the component and the loader data of the page at `/`, which every other URL showed first. A build with `spa.enabled` now accepts the request by itself.
