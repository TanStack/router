---
id: navigateComponent
title: Navigate component
---

The `Navigate` component is a component that can be used to navigate to a new location when rendered. This includes changes to the pathname, search params, hash, and location state. The underlying navigation will happen in an effect after the component has mounted.

It navigates once. New props do not make it navigate again. In React and Vue, another `key` does.

## Navigate props

The `Navigate` component accepts the following props:

### `...options`

- Type: [`NavigateOptions`](./NavigateOptionsType.md)

## Navigate returns

- `null`
