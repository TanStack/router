---
'@tanstack/router-plugin': patch
---

In Vite's bundled dev (`experimental.bundledDev`), a new route file now joins the route tree without a dev server restart. Bundled dev does not watch the project root, so the generator plugin now adds the routes directory and `tsr.config.json` to Vite's watcher there.
