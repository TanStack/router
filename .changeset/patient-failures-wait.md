---
'@tanstack/router-core': patch
---

Show the right view while a load with a failed route is still running, and when it is retried:

- When the `loader` of a layout fails while the loader of its page still runs, the pending component of the layout is shown after `pendingMs`. The layout used to be rendered with `undefined` as its loader data.
- When `beforeLoad` fails for a page that has cached data, the page is not rendered while a layout above it loads again. It used to be rendered without the context of its `beforeLoad`.
- When a refresh ends in an error or a `notFound()` that a parent layout displays, the fallback or the pending component is shown until a retry is done. The old page used to appear in between.
- While a layout loads the code of its `errorComponent` or `notFoundComponent` for a failed page, the page shows its pending component after `pendingMs`.

Pending components:

- When the data of a page is already there and only its code still loads, the page shows its pending component after `pendingMs`. The previous page used to stay until the code was there.
- When the last data of a page arrives after `pendingMs` and its pending component is not visible yet, the page is shown at once. The pending component used to appear at that moment and stay for `pendingMinMs`, for example when one response delivers the data of the page and of its layout.
- After `router.invalidate()`, a cached page waits for `pendingMs` like every other page. With an async `beforeLoad` or a blocking loader, its pending component used to appear at once and stay for `pendingMinMs`.
- The not-found page of an unknown URL stays on screen while the parents of its layout load again. The pending component of its layout used to replace it.

While a parent displays the failure of a route, the `status` of that route in `router.state.matches` is always `'pending'`, also when it has data of an earlier load. `parentMatchPromise` resolves with this `status` when the first load of the parent fails.
