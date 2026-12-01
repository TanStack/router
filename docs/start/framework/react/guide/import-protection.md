---
id: import-protection
title: Import Protection
---

Import protection prevents server-only code from leaking into client bundles and client-only code from leaking into server bundles. It runs inside TanStack Start and is enabled by default.

## How It Works

TanStack Start builds your application for two environments: **client** and **server**. Some code should only run in one environment. Import protection checks every import in your source files during development and build, and either blocks or mocks imports that cross environment boundaries.

There are two ways an import can be denied:

- **File patterns** match on the resolved file path. By default, `*.server.*` files are denied in the client environment and `*.client.*` files are denied in the server environment.
- **Specifier patterns** match on the raw import string. By default, `@tanstack/react-start/server` is denied in the client environment.

## Default Rules

Import protection is enabled out of the box with these defaults:

| Setting            | Default                                         |
| ------------------ | ----------------------------------------------- |
| `behavior` (dev)   | `'mock'` -- warn and replace with a mock module |
| `behavior` (build) | `'error'` -- fail the build                     |
| `log`              | `'once'` -- deduplicate repeated violations     |
| `mockAccess`       | `'error'` -- a used mock is logged as an error  |
| Scope              | Files inside Start's `srcDirectory`             |

**Client environment denials:**

- Files matching `**/*.server.*`
- The specifier `@tanstack/react-start/server`
- Excluded from file checks: `**/node_modules/**`

**Server environment denials:**

- Files matching `**/*.client.*`
- Excluded from file checks: `**/node_modules/**`

By default, files inside `node_modules` are excluded from the file-name checks via the `excludeFiles` option. This prevents false positives from third-party packages whose resolved filenames contain `.client.` or `.server.`. If you need to check third-party file names, set `excludeFiles: []` on the relevant environment — see [Configuring Deny Rules](#configuring-deny-rules). [File markers](#file-markers) are not file names: a marker is honoured in every file, a package's included, whatever `excludeFiles` says.

`@tanstack/react-start/server` is also a server-only-marked module (see [The server entry](#the-server-entry)): the specifier rule reports an import of it in your own files, and the marker denies it to every other module the client keeps, a package's or a workspace package's included.

These defaults mean you can use the `.server.ts` / `.client.ts` naming convention to restrict files to a single environment without any configuration. To also deny entire directories (e.g. `server/` or `client/`), add them via `files` in your [deny rules configuration](#configuring-deny-rules) — for example `files: ['**/*.server.*', '**/server/**']` for the client environment.

## Pattern Imports

Imports your bundler expands from a pattern, such as `import.meta.glob`, a template literal `import()` or Rsbuild's `import.meta.webpackContext`, are not covered: import protection reads no import in them. A denied file one of them reaches is judged by itself. Every import of it that import protection does not read (a pattern import, an import another plugin's transform adds, an import in a module the compiler does not compile) shares one module of the file: its mock, reported at each checked module importing it (in dev the report names the denied file, which the dev server compiles before it knows what imports it). [`allowImport`](#the-allowimport-callback) is asked once for each module importing it this way, with that module as `info.importer` and the file as `info.specifier` and `info.resolved`: the shared module is the real file only when every one of them is allowed. A plain import in an exempt importer (see [Scoping and Exclusions](#scoping-and-exclusions)) gets the real file through a module of its own and changes nothing for the others: what one import gets never depends on another import. Without `allowImport`, a pattern import of a denied file always gets the mock, from an exempt importer too (see [Limitations](#limitations)).

Two answers for one module fail the build. When `allowImport` allows some of the imports that share a denied file's module and not others, Vite and Rsbuild builds fail, under both behaviors, naming the file and each import with its answer and the pattern import's position. One of the answers is a mistake: give the imports the same answer, or leave the file out of the pattern that should not load it (`import.meta.glob(['../lib/*.server.ts', '!../lib/db.server.ts'])`). The Rsbuild dev server fails its compilation the same way; the Vite dev server prints it as a warning (see [Limitations](#limitations)).

On the client, a file rule judges the denied file itself, wherever it lives in your project: a pattern that reaches `../lib/*.server.ts`, or a file `exclude` matches, gets the mock and is reported. `srcDirectory`, `include` and `exclude` decide which importers are checked, not which files can be denied. On Vite this covers non-code files too (`./*.server.json`); on Rsbuild, `new URL` of a non-code file and asset queries. A package's own files in `node_modules` are not judged this way.

Asset queries are checked the same way. The text or data of a denied file (`?raw`, a JSON or CSS import) is a module: the client gets its mock, and `allowImport` is asked for each module that imports it, as for a file a pattern import reaches. It is the real text only when all of them are allowed; different answers fail the build. An exempt importer gets the mock of it too: a text has no module of its own. A URL is different (`?url`, `?worker`, an image import, `new URL(…, import.meta.url)`, CSS `url()`): a denied file is never emitted, its URL names an empty file, and `allowImport` is not asked, because no bundler tells which module a URL came from. List the file in `excludeFiles` to ship it. (Vite inlines a forced `?inline` inside `new URL` and CSS `url()` without asking: see [Limitations](#limitations).) A file's text is also denied when it mentions a server-only marker (`@tanstack/react-start/server-only`, string escapes decoded), even in a comment or in a file of another language (`.vue`, `.mdx`, `.md`): import protection reads a text as bytes, not as code. A query your bundler ignores on a script (`./session.ts?inline`; on Rsbuild also `?url` and `?sharedworker`) imports the module itself, which is compiled and checked like the file. On the server, only a plain import of a file a server rule denies is checked: a text or a URL runs nothing of a client-only file there.

```ts
// src/routes/admin.tsx: reported, and the client gets a mock of db.server.ts
const modules = import.meta.glob('../lib/*.ts')
```

The report names the pattern import and the denied file. To leave the file out, add a negative pattern:

```ts
const modules = import.meta.glob(['../lib/*.ts', '!../lib/db.server.ts'])
```

For `import.meta.webpackContext`, narrow its `regExp` so it does not match the file; for a template literal `import()`, move the file out of the directory it reads.

## Type-Only Imports

Type-only imports and re-exports are ignored by import protection because they are erased from the runtime bundle and cannot leak environment-specific code.

```ts
import type { User } from './db.server'
import { type RequestHandler } from '@tanstack/react-start/server'

export type { User } from './db.server'
```

Mixed imports still count when they include at least one runtime value. Split the type and value imports if only the type is safe to cross the environment boundary.

```ts
// This is still checked because `getUsers` is a runtime value.
import { type User, getUsers } from './db.server'
```

A value import whose bindings are only used as types (or not at all) is judged by what your bundler keeps. Its TypeScript transform erases such an import unless `verbatimModuleSyntax` applies: Vite reads it from the tsconfig that covers the file, Rsbuild from `tools.swc`. Import protection does not read tsconfig itself. It reports the import only when the bundler loads it, and an erased import is never a violation. An import whose specifiers are all written `type` (`import { type User }`) is ignored like `import type`, whatever your `verbatimModuleSyntax` setting and whatever else the module imports from that file: each value import is judged on its own.

```ts
// Reported only if the bundler keeps the import (verbatimModuleSyntax).
import { User } from './db.server'
export type Props = { user: User }
```

## File Markers

You can explicitly mark a module as server-only or client-only by adding a side-effect import at the top of the file:

```ts
// src/lib/secrets.ts
import '@tanstack/react-start/server-only'

export const API_KEY = process.env.API_KEY
```

```ts
// src/lib/local-storage.ts
import '@tanstack/react-start/client-only'

export function savePreferences(prefs: Record<string, string>) {
  localStorage.setItem('prefs', JSON.stringify(prefs))
}
```

When the plugin sees a marker import, it records the file as restricted. If that file is later imported from the wrong environment, the import is denied. Both markers in the same file is always an error.

Markers are useful when a file doesn't follow the `.server.*` / `.client.*` naming convention but still contains environment-specific code.

A marker is a static import (`import '@tanstack/react-start/server-only'`); a dynamic `import()` or `require()` of a marker is an ordinary import and is not checked (a client entry's own marker import is judged at its import whatever its form).

A marker is a statement of its file, so it holds wherever the file is and whoever imports it:

- It is honoured in every package: your app, a workspace package, an installed package (`excludeFiles` skips file-name rules only).
- It denies the file to every importer that `exclude` or `ignoreImporters` does not exempt and [`allowImport`](#the-allowimport-callback) does not allow, including a module outside `srcDirectory` and a module of an installed package. A package module the compiler does not compile (a barrel that re-exports the marked file, say) is reported at its import of the file, and a build with the `error` behavior fails. File names (`*.server.*`) keep their scope: see [Limitations](#limitations).
- A bare import of a marked file (`import './secrets'`) says that its code runs: it is a violation wherever its importer runs, even if your app declares `"sideEffects": false`. In a package that declares the file free of side effects, the bundler drops the import as it would the real file, and nothing is reported. A marked barrel that only re-exports is judged by what the client uses of it.
- A `?raw` import of a marked file is denied like any other import of it.

To take a marked file of a package as it is, list the package's module that imports it in `ignoreImporters`, or allow that module's import in `allowImport` (asked with the module as `info.importer`, see [The `allowImport` Callback](#the-allowimport-callback)). In dev, a package barrel that re-exports a marked file is served with the file's mock and one warning, even when a build would drop the re-export: the dev server does not tree-shake, as for your own barrels ([Mixed Barrels](#mixed-barrels-and-split-entry-points)).

### The server entry

`@tanstack/react-start/server` (Start's request helpers: `getRequest`, `getRequestHeaders`, `setResponseHeader`, …) imports `@tanstack/react-start/server-only`. A client import of it is a violation wherever it is written, when the client keeps the import after the compiler's removals and tree-shaking. What builds:

- a use inside `createServerFn().handler()`, `createMiddleware().server()`, `createServerOnlyFn()` or `createIsomorphicFn().server()`: the client compile removes it;
- a dynamic `import()` inside `if (import.meta.env.SSR)`;
- an import of a module the client never uses (an unused export of a package barrel), and an `import type`.

What fails the build, at the import of the module that keeps it: any value of the entry the client keeps, a constant such as `HEADERS.TSS_SHELL` included (the entry is server-only as a module, not per export), and on Vite a dynamic `import()` guarded by a runtime test the build does not remove, such as `typeof window === 'undefined'` or `isServer` from `@tanstack/router-core/isServer` (Vite keeps the server chunk). Guard it with `import.meta.env.SSR`, or move the use into one of the functions above. To take the entry as it is in a package's module, list that module in `ignoreImporters`, or allow the entry in `allowImport`. `@tanstack/react-start-server` and `@tanstack/start-server-core`, which the entry re-exports, are not marked: import the public entry.

With React Server Components, server components render in the `rsc` environment: Vite's environment of that name, and on Rsbuild the server compiler's RSC layer, which `onViolation` and `allowImport` also call `rsc` (`info.env`). It is a server environment: the server rules apply, and `info.envType === 'server'` matches it and `ssr`. A `'use client'` module that a server component imports is a client reference there: none of its code runs there, and its own imports are not checked there (they are where it runs, in SSR and on the client). The server component's import of it is how SSR, which renders the component for the page's HTML, gets the module, and it is checked like any import of the `rsc` environment: when a server rule denies the file (`**/*.client.*`, a `client-only` marker), `allowImport` and `onViolation` get `info.env === 'rsc'`, the server component as `importer`, the specifier as written and its position (`importerLoc`). An import `allowImport` allows gives SSR the real component; otherwise SSR gets its mock and the import is reported (an `'error'` build fails), and an importer that `exclude` or `ignoreImporters` exempts gives SSR the real component.

On Rsbuild, a module rule of your own that sets a `layer` (an Rspack layer other than the RSC ones) keeps that layer's import-protection state apart, like a separate environment of its compiler: `onViolation` and `allowImport` call it by the compiler's name (`info.env`: `ssr` or `client`), and the rules of that environment type apply. Start resolves the imports it reads in such a layer with the compiler's own `resolve` options: a `resolve` set on the layer's rule (other conditions or aliases) does not reach it. So an import Start judges there (a specifier pattern, a denied file) is checked, and served when allowed, as the compiler's own options resolve it, while Rspack resolves the layer's other imports with the rule's options.

## Behavior Modes

The `behavior` option controls what happens when a violation is detected:

- **`'error'`** -- The build fails with a detailed error message. This is the default for production builds.
- **`'mock'`** -- The import is replaced with a mock module that returns safe proxy values. A warning is logged but the build continues. This is the default during development.

Mock mode is useful during development because it lets you keep working even when your import graph has violations. The mock module returns a recursive Proxy, so any property access or function call on a mocked import returns another mock instead of crashing.

You can override the defaults:

<!-- ::start:tabs variant="bundler" -->

# Vite

```ts title="vite.config.ts"
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'

export default defineConfig({
  plugins: [
    tanstackStart({
      importProtection: {
        // Always error, even in dev
        behavior: 'error',
      },
    }),
  ],
})
```

# Rsbuild

```ts title="rsbuild.config.ts"
import { defineConfig } from '@rsbuild/core'
import { tanstackStart } from '@tanstack/react-start/plugin/rsbuild'

export default defineConfig({
  plugins: [
    tanstackStart({
      importProtection: {
        // Always error, even in dev
        behavior: 'error',
      },
    }),
  ],
})
```

<!-- ::end:tabs -->

Or set different behaviors per mode:

```ts
importProtection: {
  behavior: {
    dev: 'mock',
    build: 'error',
  },
}
```

### Reports from a mock at runtime (`mockAccess`)

A mock never throws, but using one usually means code that should not run there does. `mockAccess` decides what a mock reports when it is used: the first call, `new`, conversion to a string or primitive, or property write of each mocked import (reading a property reports nothing). It applies wherever a mock is served, in dev and in production builds:

- **`'error'`** (default) -- the use is reported with `console.error`.
- **`'warn'`** -- the use is reported with `console.warn`.
- **`'off'`** -- nothing is reported.

In dev, the report names the denied import, the denied file, the importer, how the mock was used and the suggested fixes. A production build's report is one line naming the environment and the denied import: the denied file relative to the project root (`../packages/shared/db.server.ts` for a file outside it), or the specifier for a denied package. It never names the importer, and the mocks of one denied file report once. With `'off'`, a production mock carries no name at all.

```ts
importProtection: {
  behavior: 'mock',
  mockAccess: 'warn',
}
```

## Configuring Deny Rules

You can add your own deny rules on top of the defaults. Rules are specified per environment using glob patterns (via [picomatch](https://github.com/micromatch/picomatch)) or regular expressions.

<!-- ::start:tabs variant="bundler" -->

# Vite

```ts title="vite.config.ts"
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'

export default defineConfig({
  plugins: [
    tanstackStart({
      importProtection: {
        client: {
          // Block specific npm packages from the client bundle
          specifiers: ['@prisma/client', 'bcrypt'],
          // Block files in a custom directory
          files: ['**/db/**'],
        },
        server: {
          // Block browser-only libraries from the server
          specifiers: ['localforage'],
        },
      },
    }),
  ],
})
```

# Rsbuild

```ts title="rsbuild.config.ts"
import { defineConfig } from '@rsbuild/core'
import { tanstackStart } from '@tanstack/react-start/plugin/rsbuild'

export default defineConfig({
  plugins: [
    tanstackStart({
      importProtection: {
        client: {
          // Block specific npm packages from the client bundle
          specifiers: ['@prisma/client', 'bcrypt'],
          // Block files in a custom directory
          files: ['**/db/**'],
        },
        server: {
          // Block browser-only libraries from the server
          specifiers: ['localforage'],
        },
      },
    }),
  ],
})
```

<!-- ::end:tabs -->

### Checking third-party packages

By default, resolved files inside `node_modules` are excluded from the file-pattern checks. This avoids false positives from packages that happen to use `.client.` or `.server.` in their distribution filenames. A package's [file markers](#file-markers) are always checked. If you want to check file names in `node_modules` too for a specific environment, set `excludeFiles` to an empty array:

```ts
importProtection: {
  server: {
    // Re-enable file-pattern checking for node_modules in the server environment
    excludeFiles: [],
  },
}
```

When you provide `excludeFiles`, it **fully replaces** the default (`['**/node_modules/**']`). To exclude additional paths while still skipping `node_modules`, include both:

```ts
importProtection: {
  client: {
    excludeFiles: ['**/node_modules/**', '**/vendor/**'],
  },
}
```

## Scoping and Exclusions

By default, import protection only checks files inside Start's `srcDirectory`. You can change the scope with `include`, `exclude`, and `ignoreImporters`:

```ts
importProtection: {
  // Only check files matching these patterns
  include: ['src/**'],
  // Skip checking these files
  exclude: ['src/generated/**'],
  // Ignore violations when these files are the importer
  ignoreImporters: ['**/*.test.ts', '**/*.spec.ts'],
}
```

## What the Compiler Guarantees

Server code stays out of the client when it is written with these primitives:

- **Server functions** (`createServerFn`): the client gets a call to the server, never the handler.
- **`createServerOnlyFn`** and the `.server()` of `createIsomorphicFn` and `createMiddleware`: the client never gets the implementation.
- **`.server` files and `server-only` markers**, through import protection: the client build fails, or gets a mock.
- **A route's `server` option**: removed from the client.

A use of these the compiler cannot follow (a builder passed to another function, stored in an object, a namespace object holding one passed around) fails the client build.

The compiler reads your code statically, which limits this guarantee:

- `import()`, `require()` and `import.meta.glob` of a builder are not followed, and nothing reports them. Attach server code to a builder you imported statically.
- Modules other plugins generate or rewrite (virtual modules, auto-imports, `ProvidePlugin`) are not followed either. In a Vite build, a virtual module with a `server-only` marker, or virtual modules importing each other, fail the build: put that code in a file of your project.
- Imports other plugins add to your modules (auto-imports, `ProvidePlugin`) are not judged by import protection: such an import of `@tanstack/react-start/server` ships to the client. A `.server` file one of them imports is still replaced by its mock, as a file no import the compiler read brought in.
- A builder call the types don't allow, made through `as any` or plain JavaScript, isn't followed. For example, a second `.server()` on a middleware that already has one, a second `.handler()` (or `.validator()`) on a server function that is already finished, or a second argument to `.handler()`: its code can ship to the client.
- A `.server` file behind a neutral module outside the protected scope (`srcDirectory`, `include`) isn't caught: the scope is about importers.
- Only the route factory call bound to a file's `Route` export has its `server`, `ssr` and `headers` removed. A second call of the same `createFileRoute` fails the build, whatever its options hold: write one `createFileRoute` call per file, bound to `Route`, with everything on that route. Other calls (through another name, wrapped or stored) aren't checked, and what they hold ships to the client. Code-based `createRoute` isn't supported by Start, and nothing removes its `server`.
- Route options the compiler can't read build with a warning: a spread (`{ ...shared, component }`), options from a call or an import (`createFileRoute('/x')(makeOptions())`) written to after their declaration, or whose object other code in the file also uses (`const z = options; z.server = …`, `export const defaults = options`), and a computed key. What they hold isn't code-split or removed, so any server code in them ships to the client. Write `server`, `ssr` and `headers` as properties of the options object in the route file, outside the spread. No warning: a spread of a local object literal only that spread reads, naming none of them, and a computed key naming a local string const (it stays unsplit). An edit of a route with options from a call or an import reloads the page.

Everything else is ordinary code. A plain call in a declaration that client code also reads ships to the client, with its import:

```ts
import { readSecret } from './secrets' // not a .server file, so not denied

const config = { name: 'app', secret: readSecret() }

export const appName = () => config.name // the client reads config, so readSecret() ships
```

Arguments ship too. A parameter only server code reads gets a build warning, because its calls keep their arguments on the client:

```ts
// warns: 'admin' still ships to the client
const requireRole = (role: string) =>
  createMiddleware().server(({ next }) => check(role, next))

export const adminOnly = requireRole('admin')
```

A parameter passed directly as the server code, as in `(fn) => createServerOnlyFn(fn)` or `(schema) => createServerFn().validator(schema)`, fails the build: the wrapper's argument would ship.

To write safe code:

- Call server-only code inside a server function, `createServerOnlyFn` or `.server()`.
- Keep modules that hold secrets in `.server` files, so import protection catches any import that survives.
- Read secrets inside the server code, not through parameters.

## Limitations

A file denied by its name (`*.server.*`, a `files` pattern) is judged from the plain imports of it that import protection reads. Some importers are not honored there, so the file is replaced by its mock even though its importer is not checked. (A [marked](#file-markers) file is denied to these importers too, as a violation.) Both err on the safe side: server code never reaches the client. A dev server warns about the denied file. A build prints one warning per denied file whose every importer is unchecked, naming the file, its importers and the fix below. These warnings are not violations: `onViolation` is not called, and the `error` behavior does not fail the build.

An exempt importer that reaches a denied file only through a pattern import:

```ts
// src/generated/registry.ts, with exclude: ['src/generated/**']
// the client gets mocks of the matched *.server.ts files
const modules = import.meta.glob('../lib/*.server.ts', { eager: true })
```

An importer outside the scope (`srcDirectory` or `include`) that imports a denied file inside it:

```ts
// lib/env.ts, outside srcDirectory: the client gets a mock of db.server.ts
import { db } from '../src/lib/db.server'
```

An importer outside the scope, or a package in `node_modules`, that reaches a denied file outside the scope only through a pattern import, or a `new URL` from an exempt or out-of-scope module on Rsbuild. A plain `import` from a module outside the scope keeps the real module of a denied file outside the scope.

To get the real module, write the import statically (a plain `import`), in a module inside the scope that `exclude` or `ignoreImporters` exempts.

An exempt importer gets the real file only where its own compile sees what denies the file: a file rule, or the marker import of a script. A marker only the compiled module holds (an SFC's `<script>`, an MDX file, one another plugin's transform adds) gives the exempt importer the mock too, and so does a marked member of an Rsbuild `source.transformImport` rewrite and a marked virtual module. Allow the import in `allowImport` to take it as it is.

The Vite dev server links an import into its module graph after its importer's compile, so it checks a shared module (see [Pattern Imports](#pattern-imports)) at the next compile of the environment: until then, an import a save adds gets what the module already is, the real file included, and the warning about two answers comes then. A module nothing imports any more stays an importer of the file until you restart the dev server, with its answer: a denied one keeps the file mocked, with the warning. A bundled dev server checks at its next full build. Builds and the Rsbuild dev server check the finished graph.

On Rsbuild, a module that a worker or service-worker plugin builds (a child compiler of the client build, such as `worker-rspack-loader` or workbox's `InjectManifest`) is checked like the client's own, but a child compiler cannot load a mock: a denied import there fails the build whatever `behavior` is, and `allowImport` is not asked. Call a server function from the worker instead.

Not covered, as in earlier versions: a `?worker`'s own imports on Vite, and a plain pattern of a non-code file on Rsbuild. Vite inlines `new URL('./file?inline', import.meta.url)` and a stylesheet's `url(./file?inline)` without asking any plugin (its `assetsInlineLimit` is not read for them), a denied file included: don't force `?inline` on a file import protection denies.

A dev server also warns about a denied file it compiles without any importer, for example when a `server.warmup` glob matches `*.server.ts` files. This is a warning, not a leak: the client gets the file's mock.

## Reading Violation Traces

When a violation is detected, the plugin shows a diagnostic message with the full import chain that led to the violation, a code snippet highlighting the offending line, and actionable suggestions.

### Server-only code in the client

This example shows a `*.server.*` file being imported transitively in the client environment:

```text
[import-protection] Import denied in client environment

  Denied by file pattern: **/*.server.*
  Importer: src/features/auth/session.ts:3:26
  Import: "../../db/queries.server"
  Resolved: src/db/queries.server.ts

  Trace:
    1. src/router.tsx:2:27 (entry) (import "./routeTree.gen")
    2. src/routeTree.gen.ts (import "./routes/index")
    3. src/routes/index.tsx:2:26 (import "../features/auth/session")
    4. src/features/auth/session.ts:3:26 (import "../../db/queries.server")

  Code:
    1 | import { logger } from '../../utils/logger'
    2 |
  > 3 | import { getUsers } from '../../db/queries.server'
      |                          ^
    4 |
    5 | export function loadAuth() {

  src/features/auth/session.ts:3:26

  Suggestions:
    - Use createServerFn().handler(() => ...) to keep the logic on the server and call it from the client via an RPC bridge
    - Use createServerOnlyFn(() => ...) to mark it as server-only (it will throw if accidentally called from the client)
    - Use createIsomorphicFn().client(() => ...).server(() => ...) to provide separate client and server implementations
    - Split the file: move the code that uses this import into a .server.ts module, and import that module only from server code (server functions, server routes, middleware .server())
```

With `behavior: 'mock'` the header says `Import mocked` instead: the build or dev server goes on, and the importer gets the mock.

### Client-only code on the server

This example shows a `*.client.*` component imported in the SSR environment. The importer renders it as a component (`<BrowserWidget />`), so the suggestion is `<ClientOnly>`, which keeps it out of the server render. `createClientOnlyFn` would throw there: it is suggested only for imports used as functions (an effect, an event handler).

```text
[import-protection] Import denied in server environment

  Denied by file pattern: **/*.client.*
  Importer: src/components/dashboard.tsx:1:31
  Import: "./browser-widget.client"
  Resolved: src/components/browser-widget.client.tsx

  Trace:
    1. src/router.tsx:2:27 (entry) (import "./routeTree.gen")
    2. src/routeTree.gen.ts:10:47 (import "./routes/dashboard")
    3. src/routes/dashboard.tsx:2:27 (import "../components/dashboard")
    4. src/components/dashboard.tsx:1:31 (import "./browser-widget.client")

  Code:
  > 1 | import { BrowserWidget } from './browser-widget.client'
      |                               ^
    2 |
    3 | export function Dashboard() {

  src/components/dashboard.tsx:1:31

  Suggestions:
    - <BrowserWidget> renders it on the server (src/components/dashboard.tsx:4:11): render it inside <ClientOnly fallback={...}><BrowserWidget /></ClientOnly> (ClientOnly from @tanstack/react-router), so the server renders the fallback and the browser the component after hydration
```

In a Vue SFC, a component the template renders stays imported on the server even inside `<ClientOnly>`. Load it in the browser only, and render it inside `<ClientOnly>`:

```vue
<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import { ClientOnly } from '@tanstack/vue-router'
import { createClientOnlyFn } from '@tanstack/vue-start'

const BrowserWidget = defineAsyncComponent(
  createClientOnlyFn(() => import('./BrowserWidget.client.vue')),
)
</script>

<template>
  <ClientOnly><BrowserWidget /></ClientOnly>
</template>
```

`defineAsyncComponent` takes the module's default export. For a named export, pick it from the module: `import('./widgets.client').then((m) => m.Chart)`.

### How to read the output

Each violation message has these sections:

| Section                          | Description                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Header**                       | Environment type where the violation occurred (`"client"` or `"server"`)                                                                                                                                                                                                                                                                    |
| **Denied by**                    | The rule that matched: file pattern, specifier pattern, or marker                                                                                                                                                                                                                                                                           |
| **Importer / Import / Resolved** | The importing file (with `file:line:col`), the raw import string, and the resolved target path                                                                                                                                                                                                                                              |
| **Trace**                        | The import chain from the app's first module (your router or entry; the framework's own entry modules are left out) to the denied import. Each step shows `file:line:col` and the import specifier used. Step 1 is tagged `(entry)` when it is an entry; a chain longer than `maxTraceDepth` starts with a line counting the steps left out |
| **Code**                         | A source code snippet with a `>` marker on the offending line and a `^` caret pointing to the exact column                                                                                                                                                                                                                                  |
| **Suggestions**                  | Actionable steps to fix the violation, tailored to the direction (server-in-client vs client-in-server)                                                                                                                                                                                                                                     |

The trace reads top-to-bottom, from the entry point to the denied module. This helps you find where the chain starts so you can restructure your code.

## Common Pitfall: Why Some Imports Stay Alive

It can look like Start "should have removed that server-only import". The important detail is that this is handled by the Start compiler:

1. The compiler rewrites environment-specific _implementations_ for the current target (client or server).
2. As part of that compilation, it prunes code and removes imports that become unused after the rewrite.

In practice, when the compiler replaces a `createServerFn()` handler with a client RPC stub, it can also remove server-only imports that were only used by the removed implementation.

Example (client build):

```ts
import { getUsers } from './db/queries.server'
import { createServerFn } from '@tanstack/react-start'

export const fetchUsers = createServerFn().handler(async () => {
  return getUsers()
})
```

Conceptually, the client build output becomes something like (simplified):

```ts
import { createClientServerFn } from '@tanstack/react-start/client-rpc'
import { createServerFn } from '@tanstack/react-start'

// Compiler replaces the handler with a client RPC stub.
// (The id is generated by the compiler; treat it as an opaque identifier.)
export const fetchUsers = /* @__PURE__ */ createClientServerFn(
  'sha256:deadbeef...',
  createServerFn(),
)

// The server-only import is removed by the compiler.
```

If the import "leaks" into code that survives compilation, it stays live and import protection will still flag it:

```ts
import { getUsers } from './db/queries.server'
import { createServerFn } from '@tanstack/react-start'

// This is fine -- the server implementation is removed for the client build
export const fetchUsers = createServerFn().handler(async () => {
  return getUsers()
})

// This keeps the import alive in the client build
export function leakyHelper() {
  return getUsers() // referenced outside server boundary
}
```

When this happens, you have a few options depending on what you want `leakyHelper` to be:

Option A: split the file so client code cannot accidentally import the leak

```ts
// src/users.ts (not `.server`: client code imports it)
import { getUsers } from './db/queries.server'
import { createServerFn } from '@tanstack/react-start'

// Safe to import from client code (compiler rewrites the handler)
export const fetchUsers = createServerFn().handler(async () => {
  return getUsers()
})
```

```ts
// src/users-leaky.server.ts
import { getUsers } from './db/queries.server'

// Server-only helper; do not import this from client code
export function leakyHelper() {
  return getUsers()
}
```

Option B: keep it in the same file, but wrap the helper in `createServerOnlyFn`

This is useful when the helper should exist, but must never run on the client. Make sure the server-only import is only referenced inside the `createServerOnlyFn(() => ...)` callback:

```ts
import { createServerOnlyFn } from '@tanstack/react-start'
import { getUsers } from './db/queries.server'

export const leakyHelper = createServerOnlyFn(() => {
  return getUsers()
})
```

On the client, the compiler output is effectively:

```ts
export const leakyHelper = () => {
  throw new Error(
    'createServerOnlyFn() functions can only be called on the server!',
  )
}
```

Notice that the `createServerOnlyFn` import is gone, and the server-only `getUsers` import is also gone because it is no longer referenced after compilation.

The same idea applies to `createIsomorphicFn()`: the compiler removes the non-target implementation and prunes anything that becomes unused.

If you see an import-protection violation for a file you expected to be "compiled away", check whether the import is referenced outside a compiler-recognized environment boundary (or is otherwise kept live by surviving code).

## False Positives: Dev vs Build

In **build mode**, import protection reports only what is in the final client bundle. A denied import is replaced by its mock, and it is a violation when the mock is in one of the bundle's chunks; a mock the bundler dropped reports nothing, and the build does not fail. What the denied module itself would do does not count: it never ships. A named import's mock is kept where the bundle uses what it stands in for. A bare import (`import './secrets.server'`, `import {} from`, `export {} from`) runs the module, so its mock is kept wherever the build keeps its importer, whatever your tree-shaking options say. So is an `import()` or `require()` the build keeps, whatever it reads; one in a branch the build drops (`if (import.meta.env.SSR)`) is not. A denied file imported by code the compiler does not read (a package module, another plugin's import) is mocked as a whole: an import of it there, used or not, is a violation where the build keeps that code, unless the package declares the file free of side effects. The build reads its chunks before its last passes over the code (dead-code removal across a chunk, minification), so a mock read only in a branch that a constant from another module rules out can still be reported.

In **dev mode**, tree-shaking may be incomplete or unavailable, so import protection can report false positives for imports that would later be compiled away.

If dev reports a violation that the build does not, the unsafe edge existed before tree-shaking but did not survive the final bundle. Even so, prefer changing the import structure so that edge does not exist in the first place.

## Mixed Barrels and Split Entry Points

Barrels are not inherently a false positive. The risky pattern is a barrel that mixes safe exports with environment-restricted ones from the same entry point.

Depending on what survives after compilation and tree-shaking, that can show up as either a real violation or a dev-only false positive. The safer structure is to split safe and restricted exports into separate entry points.

For example, avoid mixed barrels like this:

```ts
// src/lib/index.ts
export { fetchUsers } from './fetchUsers'
export { getDb } from './db.server'
```

```ts
// src/routes/users.tsx
import { fetchUsers } from '../lib'
```

Even if the client only uses `fetchUsers`, that import path still goes through a module that re-exports `getDb`.

Prefer splitting safe and server-only exports into separate entry points:

```ts
// src/lib/index.ts
export { fetchUsers } from './fetchUsers'
```

```ts
// src/lib/server.ts
export { getDb } from './db.server'
```

```ts
// src/routes/users.tsx
import { fetchUsers } from '../lib'
```

```ts
// src/server/worker.ts
import { getDb } from '../lib/server'
```

The same applies to marker-protected files (`import '@tanstack/react-start/server-only'`). If a marked file is re-exported through a mixed barrel but never consumed by client code, a build reports nothing after tree-shaking, but the better fix is still to avoid exposing that server-only edge to client-reachable code at all.

A re-export that nothing uses in your code never fails the build, whatever the denied file runs at its top level: the client gets the mock, which the bundler drops.

## The `onViolation` Callback

`onViolation` tells you about violations, for custom reporting. It does not change the outcome: to give an import the real module, use [`allowImport`](#the-allowimport-callback).

```ts
importProtection: {
  onViolation: async (info) => {
    // info.env -- environment name (e.g. 'client', 'ssr', 'rsc', ...)
    // info.envType -- 'client' or 'server'
    // info.type -- 'specifier', 'file', or 'marker'
    // info.specifier -- the raw import string
    // info.importer -- absolute path of the importing file
    // info.resolved -- absolute path of the resolved target (if available)
    // info.trace -- array of { file, line?, column?, specifier? } objects
    // info.snippet -- { lines, highlightLine, location } with the source code snippet (if available)
    await report(info)
  },
}
```

In builds, `onViolation` is called during the build, after tree-shaking of the importing environment (before its bundle is written), once per denied import that survives tree-shaking and that `allowImport` did not allow. In dev, it is called when the importing module is compiled, or, for an import the TypeScript transform may erase (see [Type-Only Imports](#type-only-imports)), when the bundler loads the import. With `log: 'once'` (the default) it is called once per denied import for the dev session; with `'always'`, each time the import is compiled or loaded again.

Returning `false` from `onViolation` used to allow the import. It no longer does anything: Start prints a message pointing here, and the import gets the normal outcome. If you returned `false`, move that decision to `allowImport` and return `true` there. Your `allowImport` runs for more imports than your `onViolation` did, and has no `trace` or `snippet` to read.

## The `allowImport` Callback

`allowImport` decides, during the build and before an import is replaced by its mock, that a denied import gets the real module. It runs in dev and in builds:

```ts
importProtection: {
  allowImport: async (info) => {
    // info.env, info.envType, info.type, info.pattern, info.behavior, info.specifier,
    // info.importer, info.importerLoc, info.resolved: as in onViolation

    if (info.importer.endsWith('/src/lib/analytics.ts') && info.type === 'specifier') {
      return true
    }
  },
}
```

- `true` gives the import the real module, from the first pass: the import is not a violation, nothing is reported for it, and `onViolation` is not called for it.
- `false` or nothing means no override: the normal outcome under `behavior`, so a build failure with `error`, a mock and a warning with `mock`.

It is called once per denied import for a build or a dev session, and the answer is remembered. An import is a file's request of a specifier in an environment (`info.env`), resolved to one file: two import declarations of the same specifier in one file are one import, and so are a static and a dynamic import of it. `info.importerLoc` is where the first of them is, and the answer is for all of them (a report names the first).

`allowImport` runs before tree-shaking, so it also sees imports tree-shaking removes later. Use it to decide, not to report: `onViolation` is the one that hears only about what stays. For the same reason its `info` has no `trace` (the import graph is not finished) and no `snippet` (source rendered for a report).

Its answers must be stable: the same answer for the same import, whatever the order of the calls or the environment build it runs in.

A denied file's module that the imports import protection cannot read share (see [Pattern Imports](#pattern-imports)) is asked about once for each module importing it: `info.importer` is that module, and `info.specifier` and `info.resolved` are the file. So is a [marked](#file-markers) file that a module the compiler does not compile imports (a package's barrel that names no Start API). The file is the real module only when every importing module is allowed; when the answers differ, the build fails (see [Pattern Imports](#pattern-imports)). A text or data import of a denied file is asked the same way; a URL of one is never asked about (see [Pattern Imports](#pattern-imports)). Without `allowImport`, such a module is always the mock.

## Disabling Import Protection

To disable import protection entirely:

```ts
importProtection: {
  enabled: false,
}
```

## Full Configuration Reference

```ts
interface ImportProtectionOptions {
  enabled?: boolean
  behavior?:
    | 'error'
    | 'mock'
    | { dev?: 'error' | 'mock'; build?: 'error' | 'mock' }
  log?: 'once' | 'always'
  mockAccess?: 'error' | 'warn' | 'off'
  include?: Array<string | RegExp>
  exclude?: Array<string | RegExp>
  ignoreImporters?: Array<string | RegExp>
  maxTraceDepth?: number
  client?: {
    specifiers?: Array<string | RegExp>
    files?: Array<string | RegExp>
    excludeFiles?: Array<string | RegExp>
  }
  server?: {
    specifiers?: Array<string | RegExp>
    files?: Array<string | RegExp>
    excludeFiles?: Array<string | RegExp>
  }
  onViolation?: (info: ViolationInfo) => void | Promise<void>
  allowImport?: (
    info: Omit<ViolationInfo, 'trace' | 'snippet'>,
  ) => void | boolean | Promise<void | boolean>
}
```

| Option                | Type                         | Default                           | Description                                                                                                                                                           |
| --------------------- | ---------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`             | `boolean`                    | `true`                            | Set to `false` to disable the plugin                                                                                                                                  |
| `behavior`            | `string \| object`           | `{ dev: 'mock', build: 'error' }` | What to do on violation                                                                                                                                               |
| `log`                 | `'once' \| 'always'`         | `'once'`                          | Whether to deduplicate repeated violations                                                                                                                            |
| `mockAccess`          | `'error' \| 'warn' \| 'off'` | `'error'`                         | How a mock reports its use at runtime (see [`mockAccess`](#reports-from-a-mock-at-runtime-mockaccess))                                                                |
| `include`             | `Pattern[]`                  | Start's `srcDirectory`            | Only check importers matching these patterns                                                                                                                          |
| `exclude`             | `Pattern[]`                  | `[]`                              | Skip importers matching these patterns                                                                                                                                |
| `ignoreImporters`     | `Pattern[]`                  | `[]`                              | Ignore violations from these importers                                                                                                                                |
| `maxTraceDepth`       | `number`                     | `20`                              | Maximum depth for import traces                                                                                                                                       |
| `client`              | `object`                     | See defaults above                | Additional deny rules for the client environment                                                                                                                      |
| `client.specifiers`   | `Pattern[]`                  | Framework server specifiers       | Specifier patterns denied in the client environment (additive with defaults)                                                                                          |
| `client.files`        | `Pattern[]`                  | `['**/*.server.*']`               | File patterns denied in the client environment (replaces defaults)                                                                                                    |
| `client.excludeFiles` | `Pattern[]`                  | `['**/node_modules/**']`          | Resolved files matching these patterns skip the file-pattern checks; markers are always checked (replaces defaults)                                                   |
| `server`              | `object`                     | See defaults above                | Additional deny rules for the server environment                                                                                                                      |
| `server.specifiers`   | `Pattern[]`                  | `[]`                              | Specifier patterns denied in the server environment (replaces defaults; defaults for `server.specifiers` are `[]`, so unlike `client.specifiers` this isn't additive) |
| `server.files`        | `Pattern[]`                  | `['**/*.client.*']`               | File patterns denied in the server environment (replaces defaults)                                                                                                    |
| `server.excludeFiles` | `Pattern[]`                  | `['**/node_modules/**']`          | Resolved files matching these patterns skip the file-pattern checks; markers are always checked (replaces defaults)                                                   |
| `onViolation`         | `function`                   | `undefined`                       | Told about each violation that stays (after tree-shaking in a build); reports only                                                                                    |
| `allowImport`         | `function`                   | `undefined`                       | Decides, before the mock, that a denied import gets the real module (`true`)                                                                                          |
