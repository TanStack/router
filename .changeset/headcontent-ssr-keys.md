---
'@tanstack/react-router': patch
'@tanstack/vue-router': patch
---

Skip `JSON.stringify` key computation for `HeadContent` tags during server rendering, and skip Vue `HeadContent` re-renders when a client navigation leaves head tags unchanged
