---
'@tanstack/router-core': patch
---

Hydrate a prerendered page as the URL it was rendered for, then load the document URL, so a `404.html` served at another path no longer throws a hydration mismatch.
