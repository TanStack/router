---
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/start-plugin-core': patch
'@tanstack/react-start': patch
'@tanstack/solid-start': patch
'@tanstack/vue-start': patch
---

With `ssr.nonce`, CSS that a route imports now also loads on client-side navigation when the page's Content Security Policy only allows styles with the nonce. Before, the browser blocked the file and the page showed an error. The optional `@rsbuild/core` peer is now `^2.1.2`, the first version whose Rspack has `import.meta.rspackNonce`.
