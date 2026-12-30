---
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/start-plugin-core': patch
---

With `ssr.nonce`, the CSS file of a lazy route now loads when the page's Content Security Policy only allows styles with the nonce. Before, the browser blocked the file and the page showed an error.
