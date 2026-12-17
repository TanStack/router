---
id: catchNotFoundComponent
title: CatchNotFound Component
---

`CatchNotFound` handles not-found errors thrown by its children during rendering, renders a fallback and optionally calls `onCatch`. In React, it resets when the router publishes the next set of matches.

## CatchNotFound props

The `CatchNotFound` component accepts the following props:

### `props.children` prop

- Type: `React.ReactNode` in React; `Vue.VNode` in Vue
- Required in React. In Vue, the default slot takes precedence over the legacy `children` prop.
- The component's children to render when there is no error

In Vue, wrap `<Outlet />` in `<CatchNotFound>` to show a fallback inside the layout when a child throws `notFound()` during rendering. The boundary also catches `notFound()` thrown by the slot itself. Other errors propagate to the nearest error boundary.

### `props.fallback` prop

- Type: `(error: NotFoundError) => React.ReactElement` in React; `(error: NotFoundError) => Vue.VNode` in Vue
- Optional
- The component to render when there is an error

### `props.onCatch` prop

- Type: `(error: any) => void`
- Optional
- A callback that will be called with the error that was thrown by the component's children

## CatchNotFound returns

- Returns the component's children if there is no error.
- Returns the `fallback` if there is an error.

## Examples

```tsx
import { CatchNotFound } from '@tanstack/react-router'

function Component() {
  return (
    <CatchNotFound
      fallback={(error) => <p>Not found error! {JSON.stringify(error)}</p>}
    >
      <ComponentThatMightThrowANotFoundError />
    </CatchNotFound>
  )
}
```
