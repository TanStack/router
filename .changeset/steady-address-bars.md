---
'@tanstack/history': patch
---

Fix cases in which the address bar and the router disagree about the current page:

- A navigation with a `state` that the browser cannot store, for example an object with a function in it, or one over the browser's limit of `pushState` calls, no longer stops the address bar from following all later navigations.
- A navigation that starts while `history.pushState` runs, for example in a page view tracker that patches it, now reaches the address bar.
- When other code changes the URL in the same tick in which a navigation starts, the router and the address bar now end at the same page.
- A blocked navigation no longer takes back one with `ignoreBlocker` that was started right after it.
- When the visitor goes back and another navigation takes place while a blocker decides, for example to a login page, the answer does not count any more. The next press of the back button used to do nothing.
- Destroying one of two histories on a page no longer stops the other one from updating the address bar. A late navigation of a destroyed history no longer throws "Illegal invocation", and a late answer of its blocker no longer changes the page.

`createMemoryHistory({ initialEntries, initialIndex: 0 })` now starts at the first entry, not at the last one.

The browser history is about 1.1 KB smaller (minified).
