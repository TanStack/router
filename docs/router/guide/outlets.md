---
title: Outlets
---

Nested routing means that routes can be nested within other routes, including the way they render. So how do we tell our routes where to render this nested content?

## The `Outlet` Component

The `Outlet` component is used to render the next potentially matching child route. `<Outlet />` doesn't take any props and can be rendered anywhere within a route's component tree. If there is no matching child route, `<Outlet />` will render `null`.

> [!TIP]
> If a route's `component` is left undefined, it will render an `<Outlet />` automatically.

A great example is configuring the root route of your application. Let's give our root route a component that renders a title, then an `<Outlet />` for our top-level routes to render.

<!-- ::start:framework -->

# React

```tsx
import { createRootRoute, Outlet } from '@tanstack/react-router'

export const Route = createRootRoute({
  component: RootComponent,
})

function RootComponent() {
  return (
    <div>
      <h1>My App</h1>
      <Outlet /> {/* This is where child routes will render */}
    </div>
  )
}
```

# Solid

```tsx
import { createRootRoute, Outlet } from '@tanstack/solid-router'

export const Route = createRootRoute({
  component: RootComponent,
})

function RootComponent() {
  return (
    <div>
      <h1>My App</h1>
      <Outlet /> {/* This is where child routes will render */}
    </div>
  )
}
```

<!-- ::end:framework -->

## The `useOutlet` Hook

> **Experimental:** `useOutlet` is experimental and subject to change.

After a navigation, `<Outlet />` renders the next page and the page before is gone. With [`useOutlet`](../api/router/useOutletHook.md), your component gets the page as a value and decides how long it stays. So you can keep pages mounted, or keep a page until its exit animation ends, for example with [Framer Motion](../how-to/integrate-framer-motion.md).

Every page has a `key` that names it: its route and its path params. `/posts/1` and `/posts/2` are two pages, `/posts/1?tab=comments` is the same page as `/posts/1`.

### Keeping Pages Mounted

This layout keeps up to five pages mounted and hides all but the current one. Their state, for example what was typed into a form, is still there when the user comes back. A sixth page takes the place of the one that was opened first:

<!-- ::start:framework -->

# React

```tsx
import { Activity, useState } from 'react'
import { createFileRoute, useOutlet } from '@tanstack/react-router'
import type { ReactElement } from 'react'

export const Route = createFileRoute('/_tabs')({
  component: TabsLayout,
})

function TabsLayout() {
  const outlet = useOutlet()
  const [pages, setPages] = useState<Array<ReactElement>>([])

  if (outlet && !pages.some((page) => page.key === outlet.key)) {
    setPages([...pages, outlet].slice(-5))
  }

  return pages.map((page) => (
    <Activity
      key={page.key}
      mode={page.key === outlet?.key ? 'visible' : 'hidden'}
    >
      {page}
    </Activity>
  ))
}
```

[`<Activity>`](https://react.dev/reference/react/Activity) needs React 19.2. It also stops the effects of the hidden pages. With an older version, use `<div key={page.key} hidden={page.key !== outlet?.key}>`.

# Solid

```tsx
import { For, createMemo } from 'solid-js'
import { createFileRoute, useOutlet } from '@tanstack/solid-router'
import type { OutletPage } from '@tanstack/solid-router'

export const Route = createFileRoute('/_tabs')({
  component: TabsLayout,
})

function TabsLayout() {
  const outlet = useOutlet()
  const pages = createMemo<Array<OutletPage>>((pages) => {
    const page = outlet()
    return !page || pages.some(({ key }) => key === page.key)
      ? pages
      : [...pages, page].slice(-5)
  }, [])

  return (
    <For each={pages()}>
      {({ key, Page }) => (
        <div hidden={key !== outlet()?.key}>
          <Page />
        </div>
      )}
    </For>
  )
}
```

<!-- ::end:framework -->

A page that the router has left keeps its last params, search, loader data and location. Its links still lead to the same places, and its [blockers](./navigation-blocking.md) no longer block navigations. When the user comes back, the page follows the router again.

Your component decides which pages stay, so keep in mind:

- The pages still show what the user has seen. Remove them after a logout.
- Redirect in [`beforeLoad`](./authenticated-routes.md), not with `<Navigate>` or in an effect. Hidden pages go on running, except inside of `<Activity>`, so they would take the user away from the page on screen. And a page that only redirects can be empty when the user comes back to it.
- Give the routes of these pages an `errorComponent`, a `notFoundComponent` and a `pendingComponent`. Without them, a hidden page that fails or suspends can replace the whole layout.
- Give them a long [`gcTime`](./data-loading.md#key-options), too. It counts from the load and is 5 minutes by default. With every navigation, the router drops older loader data of the pages it has left, even if they are still mounted, and aborts the [signal](./data-loading.md#using-the-abort-signal) of their loaders. Such a page loads again when the user comes back, and in Solid its state is gone once the `pendingComponent` shows.
- Hidden pages are still part of the document, so an `id` or a `data-scroll-restoration-id` must not occur in two pages. A link to a hash looks for the first element with this `id`, and does not scroll if it is hidden.

A page includes everything below the route that calls `useOutlet`. Call it in the layout whose child pages should stay: in the root route, `/posts/1` and `/settings` are two pages. If `/posts` has a layout of its own that should stay on screen between posts, call `useOutlet` in that layout instead, or in both.
