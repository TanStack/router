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

In React (`@tanstack/react-router`), setting [`routerOptions.outlet`](./RouterOptionsType.md#outlet-property-experimental) (experimental) replaces `<Outlet />` globally across the router. For layout-scoped UI caching without the router-wide option, see [`<ActivityOutlet>`](./activityOutletComponent.md) (experimental).
