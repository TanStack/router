---
'@tanstack/react-router': patch
---

Skip the memo wrapper for `Link` and custom links made with `createLink` during production server rendering. Ref forwarding and client memoization are unchanged.
