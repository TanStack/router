---
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Keep `Link` in control of its click handler and ref when applying `activeProps` or `inactiveProps`. Pass `onClick` and `ref` directly to `Link`. In Vue, the ref points to the component instance. Use its `$el` to access the default anchor.
