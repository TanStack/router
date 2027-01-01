---
'@tanstack/react-router': patch
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

Remove small differences between React, Solid and Vue

- Solid and Vue: moving the pointer between the children of a link with `preload="intent"` no longer restarts its `preloadDelay`. Links listen to `mouseenter` only, so a test that fires `mouseover` to start a preload has to fire `mouseenter`.
- React and Solid: a component made with `createLink` receives the prop `type`.
- Vue: the default error view is the exported `ErrorComponent`, like in React and Solid. It has no "Try Again" button, and in production the message of the error is hidden until the user opens the details.
- The undocumented component `Match` is no longer exported. `<Outlet />` renders the next match.
