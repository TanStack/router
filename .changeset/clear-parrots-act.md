---
'@tanstack/react-router': patch
---

Run inline `head().scripts` once per mounted declaration, including across hydration and child navigations. A `noModule` script no longer suppresses matching regular inline code.
