---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Show the right active link and `href` after a page has hydrated for another URL than the server has rendered

- The links of an SPA shell or of a prerendered page kept what the server had rendered. For example, the link to the home page stayed active on `/posts` until the next navigation to or from the home page.
- A link that hydrates after a navigation has started, or after a masked navigation was reloaded, no longer causes a hydration mismatch.
- A link that takes over the current hash (`hash={true}`) gets its `href`, and the server compares `activeOptions.includeHash` with an empty hash in React as well.
