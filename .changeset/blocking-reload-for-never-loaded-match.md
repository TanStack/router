---
'@tanstack/router-core': patch
---

Fix a child route being rendered with `loaderData` undefined after its loader failed and the router then reloaded. A match that never loaded now blocks the next load instead of reloading in the background.
