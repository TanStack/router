---
id: NavigateOptionsType
title: NavigateOptions type
---

The `NavigateOptions` type is used to describe the options that can be used when describing a navigation action in TanStack Router.

```tsx
type NavigateOptions = ToOptions & {
  replace?: boolean
  resetScroll?: boolean
  hashScrollIntoView?: boolean | ScrollIntoViewOptions
  viewTransition?: boolean | ViewTransitionOptions
  viewCache?: 'reuse' | 'fresh'
  ignoreBlocker?: boolean
  reloadDocument?: boolean
  href?: string
}
```

## NavigateOptions properties

The `NavigateOptions` object accepts the following properties:

### `replace`

- Type: `boolean`
- Optional
- Defaults to `false`.
- If `true`, the location will be committed to the browser history using `history.replace` instead of `history.push`.

### `resetScroll`

- Type: `boolean`
- Optional
- Defaults to `true` so that the scroll position will be reset to 0,0 after the location is committed to the browser history.
- If `false`, the scroll position will not be reset to 0,0 after the location is committed to history.

### `hashScrollIntoView`

- Type: `boolean | ScrollIntoViewOptions`
- Optional
- Defaults to `true` so the element with an id matching the hash will be scrolled into view after the location is committed to history.
- If `false`, the element with an id matching the hash will not be scrolled into view after the location is committed to history.
- If an object is provided, it will be passed to the `scrollIntoView` method as options.
- See [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollIntoView) for more information on `ScrollIntoViewOptions`.

### `viewTransition`

- Type: `boolean | ViewTransitionOptions`
- Optional
- Defaults to `false`.
- If `true`, navigation will be called using `document.startViewTransition()`.
- If [`ViewTransitionOptions`](./ViewTransitionOptionsType.md), route navigations will be called using `document.startViewTransition({update, types})` where `types` will determine the strings array passed with `ViewTransitionOptions["types"]`. If the browser does not support viewTransition types, the navigation will fall back to normal `document.startTransition()`, same as if `true` was passed.
- If the browser does not support this api, this option will be ignored.
- See [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Document/startViewTransition) for more information on how this function works.
- See [Google](https://developer.chrome.com/docs/web-platform/view-transitions/same-document#view-transition-types) for more information on viewTransition types

### `viewCache`

> [!WARNING]
> The `viewCache` navigation option is experimental and may change in minor releases. It is only available in React (`@tanstack/react-router`), and only typed once your app imports `@tanstack/react-router/view-cache`.

- Type: `'reuse' | 'fresh'`
- Optional
- Whether this navigation shows the route's most recently hidden [view cache](../../guide/view-caching.md) view that the user visited (`'reuse'`) or shows a prerendered view if one exists and otherwise mounts a new one while keeping existing hidden views for Back (`'fresh'`).
- Overrides the route's `viewCache: { revisit }`, a scoped [`<ViewCacheOutlet revisit>`](./viewCacheOutletComponent.md#revisit-prop), and [`createViewCacheOutlet({ revisit })`](./createViewCacheOutletFunction.md#revisit-option). Back and forward navigations ignore it.
- If the target match is already visible in that outlet (for example, changing a search param outside `loaderDeps`), the visible view stays mounted in place even with `viewCache: 'fresh'`.
- A [`redirect()`](./redirectFunction.md) uses its own `viewCache` option; the `viewCache` option from the navigation that triggered the redirect does not carry over.
- On [`router.preloadRoute()`](./RouterType.md#preloadroute-method), `viewCache: 'fresh'` also tells prerendering to render a new hidden view beside any existing visited hidden view.
- See [Revisiting a route](../../guide/view-caching.md#revisiting-a-route).

### `ignoreBlocker`

- Type: `boolean`
- Optional
- Defaults to `false`.
- If `true`, navigation will ignore any blockers that might prevent it.

### `reloadDocument`

- Type: `boolean`
- Optional
- Defaults to `false`.
- If `true`, navigation to a route inside of router will trigger a full page load instead of the traditional SPA navigation.

### `href`

- Type: `string`
- Optional
- This can be used instead of `to` to navigate to a fully built href, e.g. pointing to an external target.

- [`ToOptions`](./ToOptionsType.md)
