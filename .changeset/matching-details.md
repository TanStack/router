---
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Fix `<MatchRoute>`.

- Vue: `params` and `search` are compared with the page on screen. They were ignored, so `<MatchRoute to="/posts/$postId" params={{ postId: '1' }}>` showed its children on every post.
- Solid: a component that returns a function, such as `<Show>` or `<Link>`, is only shown when the route matches. It was always visible.
