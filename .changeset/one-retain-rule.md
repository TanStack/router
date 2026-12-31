---
'@tanstack/router-core': major
---

`retainSearchParams(true)` and `retainSearchParams([…])` follow the same rule: a param that the destination leaves open, or only sets through a default of `validateSearch`, keeps its current value unless an inner `stripSearchParams` removes it.

- With a list, a param that a child route strips no longer comes back through a default of its parent.
- With a list, a param is also kept when its default is `NaN`, as in `page: Number(search.page)`, or when it has the name of an object member, as in `?constructor=ferrari`.
- With a list, a listed param that is in neither URL is no longer part of the search as `undefined`. On the first visit, the listed params can therefore follow the others: `/list?page=1&sort=asc` instead of `/list?sort=asc&page=1`.
- With `true`, a value that another middleware sets is no longer replaced by the current one or removed. A value equal to the default of the param still counts as the default.
- `search: true` leads to the same URL as `search: (prev) => prev`, also when a middleware resets a param to a default that `stripSearchParams` removes. Opening the URL with that param redirects to the one without it.
- A middleware of your own can call `retainSearchParams` and `stripSearchParams` with a `search` and a `next` of its own.

The undocumented `meta` in the context of a middleware and the undocumented call `next(search, true)`, which returned it, are gone. A middleware that needs to know what the destination leaves open can call `retainSearchParams` itself. The two built-in middlewares of an older version use that call and throw now, so a library that brings its own copy of the router has to be updated as well.
