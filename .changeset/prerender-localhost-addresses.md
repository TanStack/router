---
'@tanstack/start-plugin-core': patch
---

Prerendering with Vite no longer fails with `ECONNREFUSED` in Docker containers without IPv6 or on busy machines. The preview server listened on only one address of `localhost`, usually `::1`, while requests could go to `127.0.0.1`. Both addresses now answer.
