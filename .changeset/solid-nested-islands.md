---
'@tanstack/solid-start-client': patch
---

In Solid, the server HTML of a nested `<Hydrate>` boundary stays on the page until the boundary's own code is loaded. Before, it disappeared as soon as the boundary around it hydrated, and clicks made in that time were lost. Nested `never()` boundaries keep their server HTML, too.
