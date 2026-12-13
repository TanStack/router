---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
---

Keep server-only SSR body script composition (`composeSsrBodyScripts` and initial hydration script handling) out of React and Solid client bundles, add a flat `getClientBodyScripts` helper with a shared empty fast path, memoize the client `<Scripts>` selector in `@tanstack/react-router` while reading `router.options.ssr?.nonce` dynamically (avoiding redundant selector execution on unrelated parent re-renders), read `router.options.ssr?.nonce` dynamically in `@tanstack/solid-router` `<Scripts>` without server-side memo creation, and avoid empty fallback array allocations in `getSsrBodyScriptParts`.
