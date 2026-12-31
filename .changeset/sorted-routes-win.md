---
'@tanstack/router-core': major
---

Match URLs with a smaller matcher and fix the order of similar routes

- Params with a prefix or a suffix are tried in a fixed order: the longest prefix first, then the longest suffix. It depended on other routes: next to a `/team-{$id}`, `/user-{$id}` could win over `/user-admin-{$id}`.
- A route with `params.parse` comes before a route of the same shape without it, also when they have several params: `/blog/$year/$month` before `/blog/$category/$slug`. `params.priority` decides between two of them, and between pathless layouts.
- When `params.parse` returns `false`, only that route and its children are skipped. A parser of `/$org/settings` could also hide a separate page `/$org/settings/public`, and the parser of a pathless layout the pages next to it.
- A pathless layout keeps the parser of the route above it.
- A match has the param names of its own route. With `/$user/posts`, which has a parser, and `/$author/posts/$postId`, the URL `/7/posts/3` returned `user` instead of `author`.
- `params.parse` can change the object that it gets.
- A splat with a prefix or a suffix and a parser matches encoded text: `/abx/%C3%A9` was a 404 for `/ab{$}`.
- `router.matchRoute()` and `<MatchRoute>` return `false` for a URL with a malformed escape such as `%ZZ`, and a link to such a URL gets no mask from `routeMasks`. Both threw an error.
- `routeMasks` work when the router first gets them through `router.update()` or `<RouterProvider>`. The next link or navigation crashed.
- Relative links follow a later `router.update({ trailingSlash })`.
- A path with thousands of slashes in a row no longer takes quadratic time.
