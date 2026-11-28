---
'@tanstack/router-devtools-core': patch
'@tanstack/react-router-devtools': patch
'@tanstack/solid-router-devtools': patch
'@tanstack/vue-router-devtools': patch
---

Fix the layout of `TanStackRouterDevtoolsPanel` in a fixed-height container. The panel now fills its container, so each column scrolls on its own. Long match IDs, such as cached matches with large `loaderDeps`, wrap instead of overflowing under the age column. The embedded panel no longer shows the floating devtools' close tab above itself, and the search params copy button no longer shows the browser's default button background. At narrow widths, the stacked sections share the panel's height instead of overflowing it. The logo, which closes the panel, now has an accessible name.
