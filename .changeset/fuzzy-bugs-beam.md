---
'@tanstack/router-core': patch
---

Reduce allocations when HTML closing tags span server-rendered chunks by tracking the matched document-close prefix length.
