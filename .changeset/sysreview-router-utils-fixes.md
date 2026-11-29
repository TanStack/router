---
'@tanstack/router-utils': patch
'@tanstack/router-plugin': patch
'@tanstack/start-plugin-core': patch
---

Compiler fixes:

- Start follows a factory returned by an anonymous `export default function () {}`, as it does for a named one: the client no longer refuses its importers, and SSR no longer runs a client-only function created through it.
- In dev, a file created beside a folder whose name has a dot (`x.v2.ts` beside `x.v2/index.ts`) takes the imports that resolved to the folder without a restart.
- webpack and Rspack dev map files keep the original route text for a scoped namespace (`@scope/app`, the package name by default) and for a file name with a `#`.
- Server code passed by a name a `for…in` / `for…of` head or a `catch` parameter declares (`for (const h of [() => secret]) createServerOnlyFn(h)`) is a compile error instead of shipping to the client; `declare var h` beside `var h = …` is no longer refused as a reassignment.
- A classic `@jsx` / `@jsxFrag` pragma, a Solid `use:` directive or decorator metadata naming a local that a `<Hydrate>` boundary captures or a route rename touches no longer has its JSX tags or types rewritten (an internal compiler error, or invalid output).
- `@tanstack/router-utils/compiler`: a planner's `plan` hook is optional, and a tier-0 planner's hook runs (its diagnostics included) when no tier-1 planner is admitted.
