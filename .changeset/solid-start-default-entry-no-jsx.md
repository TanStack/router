---
'@tanstack/solid-start': patch
---

Vite dev pre-bundles the dependencies of an app that uses Solid Start's default client entry when the package resolves outside the app's root (a monorepo, a pnpm store at the workspace root). The default entry no longer contains JSX, which Vite's dependency scan read as React JSX there, failing on `react/jsx-dev-runtime` and skipping pre-bundling.
