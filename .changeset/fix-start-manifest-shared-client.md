---
'@tanstack/start-plugin-core': patch
---

Ignore `client` environment builds that do not contain the configured TanStack Start client entry when capturing the Start client manifest, allowing shared Vite `client` environments (such as composed Astro + Start builds) to build multiple times without failing or overwriting the Start manifest.
