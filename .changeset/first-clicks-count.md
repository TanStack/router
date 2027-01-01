---
'@tanstack/start-client-core': patch
'@tanstack/react-start-client': patch
'@tanstack/solid-start-client': patch
'@tanstack/start-plugin-core': patch
---

`<Hydrate when={interaction()}>` no longer loses the first click or tap, and no longer runs the click handler of the element next to it.

- The click waits until the boundary's code is loaded, also when hovering or focusing has started to load it before.
- A click in a nested boundary waits for all boundaries around it.
- A clicked input keeps the focus. In React, text that was typed before hydration stays too.
- If the pointer or the focus is already inside when the page hydrates, the boundary hydrates, too.
- In React, clicks and links work in boundaries whose `when` function returns `load()` or `visible()`, and links work inside `never()`.
