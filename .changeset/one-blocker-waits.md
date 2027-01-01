---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

React, Solid and Vue share the code behind `useBlocker` and `<Block>`.

A blocker registers once and reads its options when a navigation starts. The type of its result is exported as `BlockerResolver`.

Fixes:

- A blocker keeps its place among the others when its options change, unless it is disabled in between.
- A blocker that is disabled or removed is off at once, also while an earlier one decides. A page can replace a saved form with `<Navigate>`, and the browser does not ask before it leaves the page.
- In React, a blocker works as soon as its component is on screen. After a transition or a `<Suspense>` fallback, it started some milliseconds later.
- In React, `shouldBlockFn` gets the `search` of a location after `rewrite.input` has changed it, and that of the page behind a mask, like in Solid and Vue.
- In Solid, the deprecated `<Block condition={false}>` does not block, and an app that emits declarations can export `Block` under another name.
- In Vue, `<Block>` renders its children and its default slot, and `useBlocker` follows reactive options. The deprecated `<Block blockerFn={…}>` also asks when it has no `condition`.

In Vue, a blocker now starts when its component is mounted. So the server and a component that waits in a `<Suspense>` block nothing, and the blocker of a page is asked before the one of its layout, as in React.
