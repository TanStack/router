---
'@tanstack/react-router': patch
---

Register the blocker of `useBlocker` in a layout effect, so an unload or a navigation right after the component commits is blocked too.
