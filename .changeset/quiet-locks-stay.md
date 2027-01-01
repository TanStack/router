---
'@tanstack/router-core': patch
'@tanstack/start-client-core': patch
---

Fix pages that could freeze in Safari and other WebKit browsers after calling a server function that streams its result or gets a `RawStream` as an argument. A `RawStream` argument now stays locked once the browser has sent it.
