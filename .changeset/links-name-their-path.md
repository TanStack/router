---
'@tanstack/react-router': major
'@tanstack/solid-router': major
'@tanstack/vue-router': major
---

Remove `Link` from routes and route APIs

Pass the path of the route to `<Link>` instead:

```tsx
// Version 1
<Route.Link to="../">Back</Route.Link>

// Version 2
<Link from={Route.fullPath} to="../">
  Back
</Link>
```

A route API doesn't know its path, so write it out. Mind that it can differ from the ID: the links of `getRouteApi('/_layout/posts')` start at `from="/posts"`.

An app that renders no `<Link>` no longer has its code in the bundle. Every route used to refer to it.
