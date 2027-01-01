---
id: useOutletHook
title: useOutlet hook
---

The `useOutlet` hook returns the page that [`<Outlet>`](./outletComponent.md) would render. Unlike `<Outlet>`, the page can stay rendered after the router has left it, for example to keep it mounted or to animate it out.

> **Experimental:** `useOutlet` is experimental and subject to change.

See the [Outlets guide](../../guide/outlets.md#the-useoutlet-hook) for how to use it.

## useOutlet returns

- A React element, or `null` if there is no child route.
- In Solid, an accessor of an object with the page's `key` and its component `Page`, or of `undefined` if there is no child route.

The `key` names the page: its route and its path params. The page of a route with other path params has another `key`, so its component is mounted again. Another search or hash does not change the `key`. A not-found or error view that takes the place of the child routes is a page, too.

## A page that the router has left

- It keeps its last params, search, loader data, matches and location. This also applies to its relative links, to `useRouterState` and to the `state` of the router that `useRouter` returns in it.
- Calls of `navigate` and `buildLocation` with a relative `to` start at the current location of the router, as they do after a page was unmounted.
- Its [`useBlocker`](./useBlockerHook.md) no longer blocks navigations. It still asks before the browser closes the tab, see `enableBeforeUnload`, except while `<Activity>` hides the page.
- It follows the router again as soon as the router shows a page with this `key`.

While the next page loads, `useLocation` and `useRouterState` already show the next location, as they do below an `<Outlet>`. After that, the page sees its own location again. So an effect that depends on the location runs for both changes.

## Example

Animate the page out before the next one appears:

```tsx
import { useOutlet } from '@tanstack/react-router'
import { AnimatePresence, motion } from 'framer-motion'

function Component() {
  const outlet = useOutlet()

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.main
        key={outlet?.key}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        {outlet}
      </motion.main>
    </AnimatePresence>
  )
}
```
