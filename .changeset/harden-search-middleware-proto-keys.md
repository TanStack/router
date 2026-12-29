---
'@tanstack/router-core': patch
---

Harden `retainSearchParams` and search middleware defaulted-key detection in TanStack Router against inherited `Object.prototype` keys and own `__proto__` assignments, and avoid materializing absent retained keys.
