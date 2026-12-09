---
'@tanstack/history': patch
---

Skip calling `window.history.go(-delta)` and setting `ignoreNextPop` when a blocker cancels a `popstate` event whose index delta is `0` or non-finite, preventing accidental page reloads and swallowed subsequent navigations.
