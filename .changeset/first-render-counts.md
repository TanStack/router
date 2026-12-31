---
'@tanstack/router-core': patch
'@tanstack/vue-router': patch
---

Preload once per link with `preload="render"` in Vue

A link with `preload="render"` preloads the destination that it is first rendered with, like in React and Solid. Before, it also preloaded every later destination, so a navigation started a preload for each link whose `search` or `params` it changed.
