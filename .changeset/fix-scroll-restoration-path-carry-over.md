---
'@tanstack/router-core': patch
---

Only carry path-derived scroll restoration entries across navigations when the destination DOM element is the same element that was scrolled before navigation, while keeping carry-over for explicit `data-scroll-restoration-id` containers.
