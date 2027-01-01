# @tanstack/eslint-plugin-router

## 2.0.0-next.0

### Major Changes

- [#9507](https://github.com/TanStack/router/pull/9507) [`35bb219`](https://github.com/TanStack/router/commit/35bb219ad7a6d797a003a60d62960834d44e7f58) - TanStack Router and TanStack Start v2.

## 1.163.1

### Patch Changes

- [#9367](https://github.com/TanStack/router/pull/9367) [`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9) - Build with `tsdown` instead of Vite. The public JavaScript and type exports stay the same.

- [#9367](https://github.com/TanStack/router/pull/9367) [`11a074d`](https://github.com/TanStack/router/commit/11a074d83a5bb4dc12ee9e57514fb223427c38f9) - Fix the CommonJS types: `require()` returns the plugin itself, so the declarations now use `export =` instead of a default export. The top-level `types` field now points to them too, matching `main`.

## 1.163.0

### Minor Changes

- [#9077](https://github.com/TanStack/router/pull/9077) [`430068e`](https://github.com/TanStack/router/commit/430068e494b44e5289d40523455f29e2fbd9bd6f) - Add the React-only TanStack Router ESLint rule (`no-unselected-router-state`) and dedicated `flat/react-recommended` and `react-recommended` configs while keeping `flat/recommended` and `recommended` framework-agnostic. Also fix `create-route-property-order` crashing on non-identifier spread elements or dropping non-identifier and computed properties, and withhold autofix when reordering crosses a spread, computed key, or quoted checked property.

- [#9080](https://github.com/TanStack/router/pull/9080) [`6949138`](https://github.com/TanStack/router/commit/69491384cecd76047854a8c4d30299a5a45efd20) - Add the type-aware React TanStack Router ESLint rule (`prefer-structural-sharing`) and dedicated `flat/react-recommended-type-checked` and `react-recommended-type-checked` configs while keeping AST-only configs usable without type information.

## 1.162.0

### Minor Changes

- Clean minor bump, fresh start ([#7395](https://github.com/TanStack/router/pull/7395))

## 1.161.6

### Patch Changes

- build: update to vite-config 5.x (rolldown) ([#6926](https://github.com/TanStack/router/pull/6926))

## 1.161.5

### Patch Changes

- fix: build with @tanstack/vite-config 0.4.3 ([#6923](https://github.com/TanStack/router/pull/6923))
