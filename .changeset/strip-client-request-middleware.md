---
'@tanstack/start-plugin-core': patch
---

Remove `requestMiddleware` from `createStart()` options in client builds, together with the request middleware code and imports only it references
