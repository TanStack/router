---
'@tanstack/router-core': patch
---

Navigations and preloads now request the split-off code of their matched routes (lazy route components, `.lazy()` routes and split loaders) before running `beforeLoad`. The chunks download while an async `beforeLoad` runs, instead of after every `beforeLoad` in the branch has settled.
