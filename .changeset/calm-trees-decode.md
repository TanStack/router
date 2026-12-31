---
'@tanstack/react-start-rsc': patch
---

React no longer logs "This library called use() to suspend in a previous render but did not call use() when it finished" in development when a server component finishes decoding after its first render.
