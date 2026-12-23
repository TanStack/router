---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
'@tanstack/react-start-rsc': patch
'@tanstack/router-devtools-core': patch
---

Fix type errors in the published declarations that TypeScript 7.1 reports with `skipLibCheck: false`, and give `renderToReadableStream` from `@tanstack/react-start/rsc` its type instead of `any`.
