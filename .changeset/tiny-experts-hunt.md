---
'@tanstack/router-core': patch
---

Fix route matching so that a route with a prefix or suffix (e.g. `post-sitemap{-$page}.xml`) is preferred over a plain param route such as `$categorySlug`, including when the plain param route is an index route.
