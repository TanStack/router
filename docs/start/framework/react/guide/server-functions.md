---
id: server-functions
title: Server Functions
---

## What are Server Functions?

Server functions let you define server-only logic that can be called from anywhere in your application - loaders, components, hooks, or other server functions. They run on the server but can be invoked from client code seamlessly.

```tsx
import { createServerFn } from '@tanstack/react-start'

export const getServerTime = createServerFn().handler(async () => {
  // This runs only on the server
  return new Date().toISOString()
})

// Call from anywhere - components, loaders, hooks, etc.
const time = await getServerTime()
```

Server functions provide server capabilities (database access, environment variables, file system) while maintaining type safety across the network boundary.

> [!NOTE]
> Server functions are meant to be called by your TanStack Start application. They are easy to use from your app code, and Start handles serialization across the client/server boundary. If you need an endpoint that can be called from outside your Start app, use [server routes](./server-routes) instead.

## Same-Origin Requests

Server functions are same-origin RPC endpoints for your application. Browser requests to server functions should come from the same origin, verified with Fetch Metadata (`Sec-Fetch-Site`), `Origin`, or `Referer` headers. Use server routes for public APIs or endpoints that intentionally support cross-origin requests.

TanStack Start provides `createCsrfMiddleware()` to protect server functions from cross-site requests. If your app does not define `src/start.ts`, Start installs this middleware automatically for server functions. If you define `src/start.ts`, add the middleware explicitly:

```tsx
// src/start.ts
import { createStart, createCsrfMiddleware } from '@tanstack/react-start'

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
})

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}))
```

By default, `Origin` and `Referer` checks compare against the incoming request URL origin. If your deployment needs to allow a different public origin, configure it on the CSRF middleware with `createCsrfMiddleware({ origin: 'https://app.example.com' })`.

> [!TIP]
> Requests without any of these headers (`Sec-Fetch-Site`, `Origin`, or `Referer`) are rejected by default. If your deployment strips these headers and you have another layer that guarantees same-origin server function requests, you can opt in with `createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === 'serverFn', allowRequestsWithoutOriginCheck: true })`.

## Basic Usage

Server functions are created with `createServerFn()` and can specify HTTP method:

```tsx
import { createServerFn } from '@tanstack/react-start'

// GET request (default)
export const getData = createServerFn().handler(async () => {
  return { message: 'Hello from server!' }
})

// POST request
export const saveData = createServerFn({ method: 'POST' }).handler(async () => {
  // Server-only logic
  return { success: true }
})
```

## Where to Define Server Functions

A server function must be created exactly once, when its module loads, because the server needs that one instance before any of your code runs. Define it as a top-level `const`, or in an expression the module evaluates once when it loads: an object or array literal, a call argument, `export default`, or a class's static field.

The build fails at a server function created anywhere else: inside a function or a component, a condition, a loop, or a block. Define it at the top level instead, and pass what it needs as its input:

```tsx
// ❌ created each time the component renders: a build error
function Profile({ id }: { id: string }) {
  const getUser = createServerFn().handler(async () => findUser(id))
  // ...
}

// ✅ created once, called with its input
const getUser = createServerFn()
  .validator((id: string) => id)
  .handler(async ({ data }) => findUser(data))

function Profile({ id }: { id: string }) {
  const user = getUser({ data: id })
  // ...
}
```

## Where to Call Server Functions

Call server functions from:

- **Route loaders** - Perfect for data fetching
- **Components** - Use with `useServerFn()` hook
- **Other server functions** - Compose server logic
- **Event handlers** - Handle form submissions, clicks, etc.

> [!NOTE]
> In production builds, only server functions that the built client code still references can be called over HTTP. A server function that only server code calls (for example another server function's handler or a server route) is not exposed as an endpoint, and neither is one that is only returned to the client as data, nor an exported one that no client code uses: production answers a call to it with HTTP 500 and `Server function info not found for <id>`. A build that keeps unused client code (Vite with `build.minify: 'esbuild'`, Rsbuild with `output.minify: false`) also keeps the endpoints of unused exports. This is not access control: protect data in the function itself. The dev server still answers such calls. It may log a warning when it has seen no client code for the function yet; the warning is a hint, not the production check.

```tsx
// In a route loader
export const Route = createFileRoute('/posts')({
  loader: () => getServerPosts(),
})

// In a component
function PostList() {
  const getPosts = useServerFn(getServerPosts)

  const { data } = useQuery({
    queryKey: ['posts'],
    queryFn: () => getPosts(),
  })
}
```

## File Organization

For larger applications, consider organizing server-side code into separate files. Here's one approach:

```
src/utils/
├── users.functions.ts   # Server function wrappers (createServerFn)
├── users.server.ts      # Server-only helpers (DB queries, internal logic)
└── schemas.ts           # Shared validation schemas (client-safe)
```

- **`.functions.ts`** - Export `createServerFn` wrappers, safe to import anywhere
- **`.server.ts`** - Server-only code, only imported inside server function handlers
- **`.ts`** (no suffix) - Client-safe code (types, schemas, constants)

### Example

```tsx
// users.server.ts - Server-only helpers
import { db } from '~/db'

export async function findUserById(id: string) {
  return db.query.users.findFirst({ where: eq(users.id, id) })
}
```

```tsx
// users.functions.ts - Server functions
import { createServerFn } from '@tanstack/react-start'
import { findUserById } from './users.server'

export const getUser = createServerFn({ method: 'GET' })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    return findUserById(data.id)
  })
```

### Static Imports Are Safe

Server functions can be statically imported in any file, including client components:

```tsx
// ✅ Safe - build process handles environment shaking
import { getUser } from '~/utils/users.functions'

function UserProfile({ id }) {
  const { data } = useQuery({
    queryKey: ['user', id],
    queryFn: () => getUser({ data: { id } }),
  })
}
```

The build process replaces server function implementations with RPC stubs in client bundles. The actual server code never reaches the browser.

An import that asks the bundler to skip its configured processing is the exception, on purpose: a text import (`'./users.functions?raw'`) gives the file's text, and on Rsbuild a webpack inline-loader prefix that disables the configured loaders (`'!!./users.functions'`, `'-!./users.functions'`) loads the module uncompiled, its handlers included. Use them only on files that hold nothing server-only. Import protection still checks such imports of a `.server` file.

> [!WARNING]
> Avoid dynamic imports for server functions:
>
> ```tsx
> // ❌ Can cause bundler issues
> const { getUser } = await import('~/utils/users.functions')
> ```

### Server Functions in Packages

A package of your app (a workspace package or an installed one) can export server functions: the build compiles it like your own code. List `@tanstack/react-start` in the package's `peerDependencies`, so that the app installs one copy of Start, the version it chose. A package that lists Start (or `@tanstack/start-client-core`, `@tanstack/start-server-core`, `@tanstack/start-fn-stubs`) under `peerDependencies`, `dependencies` or `optionalDependencies` declares Start: Start reads its modules as it reads yours, so a builder one of its modules hands to another under a new name is followed. A `peerDependenciesMeta` entry alone declares nothing.

A package that uses Start without declaring it is compiled only where a module names a Start API, and Start warns once for it. A builder its modules hand on is followed as in a package that declares Start (`export { base } from './base.js'`, `export *`, the `import { base } from './chunk.js'; export { base }` entry that esbuild, tsup, Rolldown and tsdown print, `export const authed = base`), except where Vite's dependency optimizer pre-bundles the package (the development server): there it is not, so the app's handlers built on it would ship to the client. Ask the package to declare Start as a peer dependency.

On Vite, Start bundles the packages that declare Start for the server and keeps them out of the dependency optimizer. It finds them from your app's `package.json`, through workspace packages and packages that declare Start (npm aliases included). A Start package that the app reaches only through an installed package that does not declare Start stays behind that package, which Vite keeps external on the server: add that package to `ssr.noExternal` and `optimizeDeps.exclude`. Restart the dev server after you install a package or edit a manifest.

[//]: # 'ServerComponentsOnly'

With React Server Components on Vite, a package whose export conditions give the browser and the server different files must re-export one module that defines its server functions from both: a server function defined in each file fails the production build, naming the browser's file (the development server answers each caller with its own file).

[//]: # 'ServerComponentsOnly'

## Parameters & Validation

Server functions accept a single `data` parameter. Since they cross the network boundary, validation ensures type safety and runtime correctness.

### Basic Parameters

```tsx
import { createServerFn } from '@tanstack/react-start'

export const greetUser = createServerFn({ method: 'GET' })
  .validator((data: { name: string }) => data)
  .handler(async ({ data }) => {
    return `Hello, ${data.name}!`
  })

await greetUser({ data: { name: 'John' } })
```

### Validation with Zod

For robust validation, use schema libraries like Zod:

```tsx
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

const UserSchema = z.object({
  name: z.string().min(1),
  age: z.number().min(0),
})

export const createUser = createServerFn({ method: 'POST' })
  .validator(UserSchema)
  .handler(async ({ data }) => {
    // data is fully typed and validated
    return `Created user: ${data.name}, age ${data.age}`
  })
```

### Form Data

Handle form submissions with FormData:

```tsx
export const submitForm = createServerFn({ method: 'POST' })
  .validator((data) => {
    if (!(data instanceof FormData)) {
      throw new Error('Expected FormData')
    }

    return {
      name: data.get('name')?.toString() || '',
      email: data.get('email')?.toString() || '',
    }
  })
  .handler(async ({ data }) => {
    // Process form data
    return { success: true }
  })
```

### Serialization Type Checking

Server function inputs and outputs cross the network boundary, so TypeScript checks that they are serializable:

- Validator input types must be serializable. `FormData` is also allowed for `POST` server functions.
- Handler return types must be serializable. `Response` objects are allowed.

This default behavior is called `strict` mode. If you intentionally need to opt out of these type-level serialization checks, pass the `strict` option to `createServerFn`:

```tsx
// Disable input and output serialization type checks
export const looseServerFn = createServerFn({ strict: false })
  .validator((data: { value: unknown }) => data)
  .handler(async ({ data }) => {
    return data.value
  })

// Disable only input serialization type checks
export const looseInputServerFn = createServerFn({
  strict: { input: false },
})
  .validator((data: { value: unknown }) => data)
  .handler(async () => {
    return { ok: true }
  })

// Disable only output serialization type checks
export const looseOutputServerFn = createServerFn({
  strict: { output: false },
}).handler(async () => {
  return getCustomSerializedValue()
})
```

> [!WARNING]
> `strict: false` only relaxes TypeScript's serialization checks. Values still need to be handled correctly by the runtime serialization layer when they are sent between the client and server. Prefer the default `strict: true` unless you know why the default serializability rules are too restrictive for a specific server function.

## Error Handling & Redirects

Server functions can throw errors, redirects, and not-found responses that are handled automatically when called from route lifecycles or components using `useServerFn()`.

### Basic Errors

```tsx
import { createServerFn } from '@tanstack/react-start'

export const riskyFunction = createServerFn().handler(async () => {
  if (Math.random() > 0.5) {
    throw new Error('Something went wrong!')
  }
  return { success: true }
})

// Errors are serialized to the client
try {
  await riskyFunction()
} catch (error) {
  console.log(error.message) // "Something went wrong!"
}
```

### Redirects

Use redirects for authentication, navigation, etc:

```tsx
import { createServerFn } from '@tanstack/react-start'
import { redirect } from '@tanstack/react-router'

export const requireAuth = createServerFn().handler(async () => {
  const user = await getCurrentUser()

  if (!user) {
    throw redirect({ to: '/login' })
  }

  return user
})
```

### Not Found

Throw not-found errors for missing resources:

```tsx
import { createServerFn } from '@tanstack/react-start'
import { notFound } from '@tanstack/react-router'

export const getPost = createServerFn()
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const post = await db.findPost(data.id)

    if (!post) {
      throw notFound()
    }

    return post
  })
```

## Advanced Topics

For more advanced server function patterns and features, see these dedicated guides:

### Server Context & Request Handling

Access request headers, cookies, and customize responses:

```tsx
import { createServerFn } from '@tanstack/react-start'
import {
  getRequest,
  getRequestHeader,
  setResponseHeaders,
  setResponseStatus,
} from '@tanstack/react-start/server'

// Public, non-personalized data — safe to cache shared across users.
export const getPublicData = createServerFn({ method: 'GET' }).handler(
  async () => {
    setResponseHeaders(
      new Headers({
        // 'public' is correct ONLY when the response does not depend on identity.
        // For anything tied to a session/user/tenant, see the authenticated example below.
        'Cache-Control': 'public, max-age=300',
        'CDN-Cache-Control': 'max-age=3600, stale-while-revalidate=600',
      }),
    )
    setResponseStatus(200)
    return fetchPublicData()
  },
)
```

> **Cache-Control safety:** `public` tells every CDN/proxy between you and the user that the response can be served to anyone. If the handler reads a session, cookie, or auth header — or branches on identity at all — using `public` will cache one user's response and replay it to the next user (cross-tenant data leak). For authenticated responses, use `private`:

```tsx
// Authenticated data — must NOT be 'public'.
export const getMyOrders = createServerFn({ method: 'GET' }).handler(
  async () => {
    const session = await requireSession()
    setResponseHeaders(
      new Headers({
        // 'private' = only the user-agent may cache. Vary by Cookie/Authorization
        // so any intermediary that does cache keys by identity, not URL alone.
        'Cache-Control': 'private, max-age=60',
        Vary: 'Cookie, Authorization',
      }),
    )
    return db.orders.findMany({ where: { userId: session.userId } })
  },
)

// For sensitive data, opt out entirely:
// setResponseHeaders(new Headers({ 'Cache-Control': 'no-store' }))
```

Available utilities:

- `getRequest()` - Access the full Request object
- `getRequestHeader(name)` - Read a specific request header
- `setResponseHeader(name, value)` - Set a single response header
- `setResponseHeaders(headers)` - Set multiple response headers via Headers object
- `setResponseStatus(code)` - Set the HTTP status code

### Streaming

Stream typed data from server functions to the client. See the [Streaming Data from Server Functions guide](./streaming-data-from-server-functions).

### Raw Responses

Return a `Response` for binary data or custom content types, and the call resolves with it. Throw a `Response` instead to reject the call with it. Either way, the caller receives its body and headers, and its status unless a response helper set one. The browser follows a `Response` with a redirect status and a `Location` header before the caller sees it, so use `redirect()` to send the user elsewhere.

### Progressive Enhancement

Use server functions without JavaScript by leveraging the `.url` property with HTML forms.

### Middleware

Compose server functions with middleware for authentication, logging, and shared logic. See the [Middleware guide](./middleware.md).

> **Protect data in the endpoint that serves it.** Server functions are API endpoints reachable independently of whichever route renders the calling UI. Apply `authMiddleware` or an equivalent in-handler check to every server function that reads or writes private data. `beforeLoad` is useful route UX, but it is not the data boundary. See [Authentication Server Primitives](./authentication-server-primitives.md).

### Static Server Functions

Cache server function results at build time for static generation. See [Static Server Functions](./static-server-functions).

### Server Components

Server functions can return Server Components - server-rendered React components that the client can compose. See [Server Components](./server-components.md).

### Request Cancellation

Handle request cancellation with `AbortSignal` for long-running operations.

### Function ID generation for production build

Server functions are addressed by a generated, stable function ID under the hood. These IDs are embedded into the client/SSR builds and used by the server to locate and import the correct module at runtime.

By default, IDs are SHA256 hashes (64 hex digits) of the file and function name, to avoid leaking file paths.
If two server functions end up with the same ID (including when using a custom generator), the system de-duplicates by appending an incrementing suffix like `_1`, `_2`, etc., numbered in build order: the functions client code references first, then server-only ones (with RSC, the server build comes first), each group by file path, then by source order within a file.

Customization:

You can customize function ID generation for the production build by providing a `generateFunctionId` function when configuring the TanStack Start build tool plugin.

The generator receives:

- `filename`: the file's path relative to the project root, e.g. `src/routes/users.tsx`.
- `functionName`: the server function's variable name followed by `_createServerFn_handler`, e.g. `getUser_createServerFn_handler`. When a file uses the same name for more than one server function, the later ones, in source order, get `_1`, `_2`, … (as before, a numbered name keeps only ASCII letters, digits, `_` and `$` and loses a leading or trailing `_`: a second `_under` gets `under_createServerFn_handler_1`). A server function that isn't declared as a variable takes the name it's assigned to (an object property, a class field), `default` for `export default`, and `fn` otherwise. A name that isn't a JavaScript identifier (a string property key) has `_` for each character other than ASCII letters, digits, `_` and `$`. A non-ASCII identifier is kept as is, so replace its characters before embedding `functionName` in an ID.

Return `undefined` (or an empty string) to use the default ID. Prefer deterministic inputs (filename + functionName) so IDs remain stable between builds.

A production build answers HTTP calls only for the server functions its client code calls (see above). With `generateFunctionId` set, it tells them apart by a build token each client stub passes to the client RPC (`#` and 16 hex digits, 13 to 14 bytes gzipped per server function the client keeps), not by the ID: a custom ID is any text, and a string of your app equal to an unused function's ID does not make that function callable. The token is never sent; like a default ID, it is a hash of the file's path and the function's name, so it hides neither. Client middleware can still find it by reflection on the function it is given (a non-enumerable symbol property): it is not a secret, only a spelling the build looks for in the compiled client code. A custom minifier must keep the string arguments of the client RPC calls; one that drops them makes the client's calls answer `Server function info not found`. With `generateFunctionId` set, the client stubs import the client RPC from `@tanstack/react-start/client-rpc-gated` instead of `@tanstack/react-start/client-rpc`, so a `resolve.alias` of the exact `client-rpc` subpath (to wrap the client RPC) must also alias `client-rpc-gated` (its `createGatedClientServerFn`).

The ID becomes one segment of the server function's URL (`/_serverFn/<id>`), unencoded, so use only ASCII letters, digits, `-`, `.`, `_`, `~` and `$`, and not `.` or `..`. An ID with whitespace, a control or non-ASCII character, or any of `"`, `#`, `/`, `<`, `>`, `?`, `\`, `^`, `` ` ``, `{` and `}`, an ID that is `.` or `..`, or one with a percent-encoding the server reads as another ID (`%41`, read as `A`; `%2E`, read as `.`; `%3c`, read as `%3C`) or rejects, fails the build with an error naming the file, the function and the ID: the request would reach another function or none. Other characters (`%`, `+`, `:`, `;`, `@`, `'`, `|`, `[`, `]`, …) still work, with a deprecation warning: the next major version rejects them, since proxies and servers may encode or normalise them in the URL. `filename` contains `/`, so hash it (as in the example below) rather than embedding it as is.

Please note that this customization is **experimental** and subject to change.

Example:

<!-- ::start:tabs variant="bundler" -->

# Vite

```ts title="vite.config.ts"
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'

export default defineConfig({
  plugins: [
    tanstackStart({
      serverFns: {
        generateFunctionId: ({ filename, functionName }) => {
          return crypto
            .createHash('sha1')
            .update(`${filename}--${functionName}`)
            .digest('hex')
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
      serverFns: {
        generateFunctionId: ({ filename, functionName }) => {
          return crypto
            .createHash('sha1')
            .update(`${filename}--${functionName}`)
            .digest('hex')
        },
      },
    }),
  ],
})
```

<!-- ::end:tabs -->

---

> **Note**: Server functions use a compilation process that extracts server code from client bundles while maintaining seamless calling patterns. On the client, calls become `fetch` requests to the server.
