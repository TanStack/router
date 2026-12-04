---
'@tanstack/eslint-plugin-router': minor
---

Add the React-only TanStack Router ESLint rule (`no-unselected-router-state`) and dedicated `flat/react-recommended` and `react-recommended` configs while keeping `flat/recommended` and `recommended` framework-agnostic. Also fix `create-route-property-order` crashing on non-identifier spread elements or dropping non-identifier and computed properties, and withhold autofix when reordering crosses a spread, computed key, or quoted checked property.
