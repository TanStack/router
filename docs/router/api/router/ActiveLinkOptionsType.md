---
id: ActiveLinkOptionsType
title: ActiveLinkOptions type
---

The `ActiveLinkOptions` type extends the [`LinkOptions`](./LinkOptionsType.md) type and contains additional options that can be used to describe how a link should be styled when it is active.

```tsx
type ActiveLinkProps = Omit<React.ComponentProps<'a'>, 'onClick' | 'ref'> & {
  [key: `data-${string}`]: unknown
}

type ActiveLinkOptions = LinkOptions & {
  activeProps?: ActiveLinkProps | (() => ActiveLinkProps)
  inactiveProps?: ActiveLinkProps | (() => ActiveLinkProps)
}
```

## ActiveLinkOptions properties

Pass `onClick` and `ref` directly to `Link`, not in `activeProps` or `inactiveProps`.

In Vue, a ref on `Link` points to the component instance. For the default anchor, use the instance's `$el`.

### `activeProps`

- Type: `ActiveLinkProps | (() => ActiveLinkProps)`
- Optional
- The props that will be applied to the anchor element when the link is active

### `inactiveProps`

- Type: `ActiveLinkProps | (() => ActiveLinkProps)`
- Optional
- The props that will be applied to the anchor element when the link is inactive
