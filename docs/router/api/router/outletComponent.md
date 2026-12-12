---
id: outletComponent
title: Outlet component
---

The `Outlet` component is a component that can be used to render the next child route of a parent route.

## Outlet props

The `Outlet` component does not accept any props.

## Outlet returns

- If matched, the child route match's `component`/`errorComponent`/`pendingComponent`/`notFoundComponent`.
- If not matched, `null`.

In React (`@tanstack/react-router`), the [`outlet`](./RouterOptionsType.md#outlet-property-experimental) router option (experimental) replaces what every `<Outlet />` renders. To keep hidden child views in a single layout without that option, use [`<ViewCacheOutlet>`](./viewCacheOutletComponent.md) (experimental).
