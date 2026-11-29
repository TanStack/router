---
'@tanstack/start-plugin-core': patch
---

Rsbuild: `server.build.staticNodeEnv: false` leaves the server's `process.env.NODE_ENV` to runtime, as on Vite, and Start resolves its output directories against the app's root, so SPA, prerender and sitemap builds started from another working directory find the server build.
