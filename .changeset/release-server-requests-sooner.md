---
'@tanstack/router-core': patch
---

Free the memory of finished server requests sooner. The server created the `manifest` getter of `router.ssr` for every request, and V8 keeps such a getter and everything it refers to, including the `Request`, until the next major garbage collection.
