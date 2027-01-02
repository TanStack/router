---
'@tanstack/solid-router': patch
---

Fix `Link` merging array and object `class` values with active/inactive classes. They are now flattened instead of being comma-joined or rendered as `[object Object]`.
