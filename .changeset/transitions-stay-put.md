---
'@tanstack/router-core': minor
---

Pass `action` to a function for the `types` of a view transition. It is what the history did to get to the page: `'PUSH'`, `'REPLACE'`, `'BACK'`, `'FORWARD'` or `'GO'`.

The undocumented property `router.shouldViewTransition` is gone. To decide which navigations have a view transition, pass a function for the `types` to `defaultViewTransition`. The navigation guide has an example.
