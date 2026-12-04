---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
---

Keep server-only SSR body script composition (`composeSsrBodyScripts` and initial hydration script handling) out of React and Solid client bundles, avoid server-side memo creation in Solid `<Scripts>`, and collect route and manifest scripts in a single pass in `getSsrBodyScriptParts`.
