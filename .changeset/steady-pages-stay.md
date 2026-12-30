---
'@tanstack/router-core': patch
---

Only scroll after navigations, and keep scroll positions while a page loads.

- Loading the page on screen again, for example with `router.invalidate({ sync: true })`, leaves the window and all boxes where the user has scrolled to.
- Hydration leaves the window where the user has scrolled to, also after a reload and at a hash.
- A second click on a link to a hash scrolls to its target again, and respects `hashScrollIntoView`.
- A blocked way back, and going back before the next page appears, no longer move the window.
- With `scrollRestoration`, a box like a sidebar that the user scrolls while the next page loads no longer jumps back when that page appears.
- With `scrollRestoration`, going back returns to the position where the page was last seen, also when pending UI has replaced it.
- A `getScrollRestorationKey` that is set with `router.update()` is used.
