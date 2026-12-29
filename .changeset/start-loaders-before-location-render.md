---
'@tanstack/router-core': patch
---

Start route loaders as soon as a navigation plans them, before framework bindings re-render components that subscribe to the pending location (such as `Link` active state and `useLocation`). Loader requests now overlap that render work instead of waiting for it.
