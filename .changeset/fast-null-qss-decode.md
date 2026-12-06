---
'@tanstack/router-core': patch
---

Optimize query string decoding (`qss.decode`) by allocating fast-property null-prototype objects for populated results while keeping lightweight `Object.create(null)` objects for empty queries.
