# @tanstack/eslint-plugin-router

## 1.163.0

### Minor Changes

- [#9077](https://github.com/TanStack/router/pull/9077) [`430068e`](https://github.com/TanStack/router/commit/430068e494b44e5289d40523455f29e2fbd9bd6f) - Add the React-only TanStack Router ESLint rule (`no-unselected-router-state`) and dedicated `flat/react-recommended` and `react-recommended` configs while keeping `flat/recommended` and `recommended` framework-agnostic. Also fix `create-route-property-order` crashing on non-identifier spread elements or dropping non-identifier and computed properties, and withhold autofix when reordering crosses a spread, computed key, or quoted checked property.

## 1.162.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

## 1.161.6

### Patch Changes

- build: update to vite-config 5.x (rolldown) ([#6926](https://github.com/TanStack/router/pull/6926))

## 1.161.5

### Patch Changes

- fix: build with @tanstack/vite-config 0.4.3 ([#6923](https://github.com/TanStack/router/pull/6923))
