---
'@tanstack/router-core': patch
---

Fix type errors when `retainSearchParams` or `stripSearchParams` is used on a route that has no `validateSearch` of its own and inherits its search params from a parent route.

Listing a key in `retainSearchParams` is now a type error in every TypeScript version when neither the route nor its parents define a search schema. TypeScript 7.1 already rejected it.
