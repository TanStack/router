---
'@tanstack/vue-router': patch
---

Make the `<Navigate>` component of Vue navigate. It registered its lifecycle hook outside of a component instance, so rendering it did nothing. In templates it understands `<Navigate to="/login" replace :reset-scroll="false" />`.
