---
'@tanstack/router-core': patch
---

Build the location of a link in less time

A link keeps the location that it built on its own copy of the options. The router no longer looks it up in a `WeakMap`, whose entries cost time to add and to collect.
