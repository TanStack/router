---
id: LinkOptionsType
title: LinkOptions type
---

The `LinkOptions` type extends the [`NavigateOptions`](./NavigateOptionsType.md) type and contains additional options that can be used by TanStack Router when handling actual anchor element attributes.

```tsx
type LinkOptions = NavigateOptions & {
  target?: HTMLAnchorElement['target']
  activeOptions?: ActiveOptions
  preload?: false | 'intent' | 'viewport' | 'render'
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

- Type: `false | 'intent' | 'viewport' | 'render'`
- Optional
- If set, the link's preloading strategy will be set to this value.
- **Experimental (React):** Also accepts a `Trigger`, a `PreloadPlan` or the result of `preloadPlan(...)`. A plan replaces the whole router default. Trigger delays are configured on the factory, not with `preloadDelay`.
- See the [Preloading guide](../../guide/preloading.md) for more information.

### `preloadDelay`

- Type: `number`
- Optional
- Applies only to `'intent'` and `'viewport'`. Touch intent preloads immediately. Leaving, blurring or exiting the viewport cancels the corresponding wait. React's `intent()` and `visible()` ignore this option and default to no delay. See [migrating the delay and viewport margin](../../guide/preloading.md#preload-delay).

### `disabled`

- Type: `boolean`
- Optional
- If true, will render the link without the href attribute
