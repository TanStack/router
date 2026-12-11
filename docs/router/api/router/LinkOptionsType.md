---
id: LinkOptionsType
title: LinkOptions type
---

The `LinkOptions` type extends the [`NavigateOptions`](./NavigateOptionsType.md) type and contains additional options that can be used by TanStack Router when handling actual anchor element attributes.

```tsx
type PreloadTrigger = 'intent' | 'viewport' | 'render' | 'pointerdown'

type LinkOptions = NavigateOptions & {
  target?: HTMLAnchorElement['target']
  activeOptions?: ActiveOptions
  preload?:
    | false
    | PreloadTrigger
    | { data?: PreloadTrigger; prerender?: false | PreloadTrigger }
  preloadDelay?: number
  disabled?: boolean
}
```

## LinkOptions properties

The `LinkOptions` object accepts/contains the following properties:

### `target`

- Type: `HTMLAnchorElement['target']`
- Optional
- The standard anchor tag target attribute

### `activeOptions`

- Type: `ActiveOptions`
- Optional
- The options that will be used to determine if the link is active

### `preload`

- Type: `false | 'intent' | 'viewport' | 'render' | 'pointerdown' | { data?: PreloadTrigger; prerender?: false | PreloadTrigger }`
- Optional
- If set, the link's preloading strategy will be set to this value.
- `'pointerdown'` (experimental) preloads as soon as a mouse button, finger, or pen is pressed on the link, without waiting for `preloadDelay`. The `click` event only fires when the pointer is released.
- In React, once your app imports `@tanstack/react-router/activity`, the object form `{ data?: PreloadTrigger; prerender?: false | PreloadTrigger }` (experimental) sets one trigger for preloading loader data and another for rendering the route's hidden UI with [`activityPrerender`](./activityPrerenderFunction.md). The `prerender` trigger also loads data. A single trigger on a link, such as `preload="intent"`, is short for `{ data: 'intent' }`. When `defaultPreload` is an object, keys the link omits come from it. When `defaultPreload` is a single trigger, an omitted `data` uses that trigger.
- See the [Preloading guide](../../guide/preloading.md) and the [Activity Caching guide](../../guide/activity-caching.md) for more information.

### `preloadDelay`

- Type: `number`
- Optional
- Delay focus, hover, and viewport preloading by this many milliseconds. Touch intent preloads immediately. If focus or hover ends, or the link leaves the viewport before the delay, the preload will be cancelled.

### `disabled`

- Type: `boolean`
- Optional
- If true, will render the link without the href attribute
