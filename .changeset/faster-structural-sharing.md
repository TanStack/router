---
'@tanstack/router-core': patch
---

Speed up structural sharing in `replaceEqualDeep`. Search and params comparisons do less work, and a flat object with a changed value skips the hidden-key checks.
