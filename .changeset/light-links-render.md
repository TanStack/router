---
'@tanstack/router-core': minor
'@tanstack/react-router': minor
'@tanstack/solid-router': minor
'@tanstack/vue-router': minor
---

Render links, matches and route hooks with less code and less work. React, Solid and Vue share one place that decides what a link shows.

Fixes in Vue:

- A `Link` keeps a `style` that is given as a string.
- Two listeners for the same event on a `Link`, for example one of a wrapper component and one of its parent, are both called. Such a click used to throw.
- After hydration, a `Link` with `activeOptions: { includeHash: true }` follows the hash of the URL. It used to keep the state of the server, which does not know the hash.
- The `isActive` of a link's slot is right when `activeProps` or `inactiveProps` set `data-status`.
- Links follow `router.update({ rewrite })` and `router.invalidate()`, like in React and Solid. They used to keep the old address until the next navigation.

Fixes in Solid:

- `useMatch` and the other route hooks throw where they are called when their route is not active. The component used to go on with `undefined`.
- A `Link` that appears while its page is being left builds from that page, like in React and Vue.

Changes:

- One error boundary per route handles errors and `notFound()` thrown while rendering. When a `notFoundComponent` throws while it shows such a `notFound()`, the parent route handles it, not the `errorComponent` of the same route.
- In React, sibling routes that share a component keep its state also when only one of them has a `notFoundComponent`.
- A `Link` in Solid follows the signals that its `params`, `search`, `hash` and `state` functions read.
- Links in Solid and Vue listen to hover, focus and touch events only when they preload on intent.
- The listeners of a `Link` in Solid run in the order of its props, like on an `<a>`.
- Solid and Vue add the line "Error preloading route!" to the error of a failed preload only in development, like React.
