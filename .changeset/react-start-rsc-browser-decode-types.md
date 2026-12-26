---
'@tanstack/react-start-rsc': patch
---

Type the exports of `@tanstack/react-start-rsc/rsbuild/browser-decode` in its published declarations. They were re-exported from `react-server-dom-rspack/client.browser`, which ships no types, so they resolved to `any`.
