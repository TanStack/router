---
'@tanstack/start-client-core': patch
---

Copy options in the `createMiddleware` builders so middlewares branched from the same base no longer share validators or handlers.
