---
'@tanstack/router-core': patch
'@tanstack/react-router': patch
'@tanstack/solid-router': patch
'@tanstack/vue-router': patch
---

Keep layouts and pending components on screen in more cases while a page loads.

- A pending component stays for `pendingMinMs` also when a layout above it loads again and has no pending component.
- After an error or a 404, a layout that a loading page already shows stays on screen when another navigation to that layout, or `router.invalidate()`, replaces the load. It used to make room for its own pending component.
- A layout on screen also stays for an unknown URL. When `beforeLoad`, a blocking loader or the code of the `notFoundComponent` took longer than `pendingMs`, the pending component of the layout replaced it until the 404 appeared in its outlet. Now the old page stays there until then.
- In development, a route file that is saved while a page still loads replaces that load. The new code used to wait for it, so the fix for a loader that hangs did not run before the next navigation or a reload of the page.

Two undocumented internals changed. A match that shows a failure in its outlet has one field, `_outlet`, in place of `_notFound` and `_error`. The router option `additionalContext` is only read on the server, where TanStack Start sets it.
