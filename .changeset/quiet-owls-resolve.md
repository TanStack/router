---
'@tanstack/router-core': patch
---

Resolve `@tanstack/router-core/scroll-restoration-script` to the server entry in `workerd` and `worker` environments, so SSR on Cloudflare Workers emits the inline scroll restoration script.
