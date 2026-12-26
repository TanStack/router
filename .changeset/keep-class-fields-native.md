---
'@tanstack/react-router': patch
'@tanstack/router-core': patch
---

Free the router of a finished server request without waiting for a major garbage collection. `RouterCore` and `CatchBoundary` now ship with native class fields, because V8 keeps the functions that a constructor assigns until then.
