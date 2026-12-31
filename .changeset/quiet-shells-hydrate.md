---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/start-plugin-core': patch
---

Hydrate the prerendered shell of SPA mode correctly at every URL. A shell shows the pending UI of the page that it was rendered for, usually the one at `/`, but the browser hydrated it with the page of the current URL. React reported error #418 and rendered the whole document again, for example at an unknown URL. Solid kept showing the pending UI instead of the not-found view when the root only had a `shellComponent`. In Vue it was a hydration mismatch, which Vue Start hides. The pending UI of the shell now stays until there is something to show for the current URL, so the page is not blank for a moment. Only apps with `spa.enabled` get the code for it.
