---
id: no-unselected-router-state
title: Require select on React TanStack Router state hooks
---

In `@tanstack/react-router`, the following hooks subscribe to router state via React's `useSyncExternalStore`:

- `useRouterState`
- `useMatches`
- `useChildMatches`
- `useParentMatches`

Calling any of these hooks without a `select` option subscribes the component to the entire router state or full matches array, which causes unnecessary React re-renders on every router state update. Passing a `select` function restricts the subscription so the component only re-renders when the selected value changes.

This rule applies only to `@tanstack/react-router`. It ignores hooks imported from `@tanstack/solid-router`, `@tanstack/vue-router`, or other modules, and is included in the `flat/react-recommended` and `react-recommended` configs.

See the [Render Optimizations guide](../guide/render-optimizations.md) for more information.

## Rule Details

Examples of **incorrect** code for this rule:

<!-- ::start:tabs variant="files" -->

```tsx title="src/components/Header.tsx"
/* eslint "@tanstack/router/no-unselected-router-state": "warn" */
import { useMatches, useRouterState } from '@tanstack/react-router'

export function Header() {
  const state = useRouterState()
  const matches = useMatches()

  return (
    <div>
      {state.location.pathname} ({matches.length})
    </div>
  )
}
```

<!-- ::end:tabs -->

Examples of **correct** code for this rule:

<!-- ::start:tabs variant="files" -->

```tsx title="src/components/Header.tsx"
/* eslint "@tanstack/router/no-unselected-router-state": "warn" */
import { useMatches, useRouterState } from '@tanstack/react-router'

export function Header() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const matchCount = useMatches({
    select: (matches) => matches.length,
  })

  return (
    <div>
      {pathname} ({matchCount})
    </div>
  )
}
```

<!-- ::end:tabs -->

## Attributes

- [x] ✅ React Recommended (`flat/react-recommended`, `react-recommended`)
- [ ] 🔧 Fixable
