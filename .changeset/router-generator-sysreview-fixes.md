---
'@tanstack/router-generator': patch
'@tanstack/start-plugin-core': patch
---

- The root route of a `physical()` mount with a path prefix stays a root route: its `createRootRouteWithContext` declaration is no longer rewritten.
- A Vue component and a TypeScript route file sharing a name can be used for two routes.
- Route constructor repair keeps an import that a type still references (`typeof createRootRoute`).
- An import added to a route file whose `'use client'` directive has a trailing comment goes below that line instead of breaking the file.
- Prerender discovery includes a static route whose component is in its lazy file or a component piece (`about.lazy.tsx`, `about.component.vue`).
