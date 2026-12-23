---
'@tanstack/react-router': patch
'@tanstack/router-core': patch
---

Avoid scanning the interior of React 19 SSR chunks for the document close while hydration data is pending.
