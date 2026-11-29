---
'@tanstack/router-plugin': patch
---

A Vite app that registers `tanstackRouter()` next to `tanstackStart()` builds again: the router plugin leaves the route modules to Start's compiler in the environments Start compiles, instead of both splitting them. Before, Start's compiler emptied the split modules the router plugin had made, so a binding the component and another route option both read (`validateSearch`, say) failed the build with `MISSING_EXPORT` from the route's shared split module, and each route warned that it reached the compiler with different code under its module ids.
