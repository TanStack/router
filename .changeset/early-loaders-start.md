---
'@tanstack/router-core': major
---

Start the loaders of a navigation before the page renders its new location

When no route of the new page has a `beforeLoad`, its loaders used to start after the framework had updated everything that depends on the location, for example the active state of all links. With many links on the page, the requests now start earlier by the time of that update.

Effects that follow the location, like `useEffect(…, [location.pathname])`, therefore run after the loaders have started. An effect that sends users without a session to a login page still does so, but the request of the page is already on its way and is then aborted. Use `beforeLoad` with `redirect()` to prevent it.
