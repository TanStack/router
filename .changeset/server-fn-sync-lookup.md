---
'@tanstack/react-start-rsc': patch
'@tanstack/start-plugin-core': patch
'@tanstack/start-server-core': patch
---

Look up server functions without waiting once their module is loaded. In production builds with Vite and RSC, calls no longer repeat the `import()` of the RSC entry.
