---
title: History Types
---

While it's not required to know the `@tanstack/history` API itself to use TanStack Router, it's a good idea to understand how it works. Under the hood, TanStack Router requires and uses a `history` abstraction to manage the routing history.

If you don't create a history instance, a browser-oriented instance of this API is created for you when the router is initialized. If you need a special history API type, You can use the `@tanstack/history` package to create your own:

- `createBrowserHistory`: The default history type.
- `createHashHistory`: A history type that uses a hash to track history.
- `createMemoryHistory`: A history type that keeps the history in memory.
- `createServerHistory`: A history type with a fixed request URL and no-op navigation, used by the SSR request handlers.

Once you have a history instance, you can pass it to the `Router` constructor:

<!-- ::start:framework -->

# React

```ts
import { createMemoryHistory, createRouter } from '@tanstack/react-router'

const memoryHistory = createMemoryHistory({
  initialEntries: ['/'], // Pass your initial url
})

const router = createRouter({ routeTree, history: memoryHistory })
```

# Solid

```ts
import { createMemoryHistory, createRouter } from '@tanstack/solid-router'

const memoryHistory = createMemoryHistory({
  initialEntries: ['/'], // Pass your initial url
})

const router = createRouter({ routeTree, history: memoryHistory })
```

<!-- ::end:framework -->

## Browser Routing

The `createBrowserHistory` is the default history type. It uses the browser's history API to manage the browser history.

## Hash Routing

Hash routing can be helpful if your server doesn't support rewrites to index.html for HTTP requests (among other environments that don't have a server).

<!-- ::start:framework -->

# React

```ts
import { createHashHistory, createRouter } from '@tanstack/react-router'

const hashHistory = createHashHistory()

const router = createRouter({ routeTree, history: hashHistory })
```

# Solid

```ts
import { createHashHistory, createRouter } from '@tanstack/solid-router'

const hashHistory = createHashHistory()

const router = createRouter({ routeTree, history: hashHistory })
```

<!-- ::end:framework -->

## Memory Routing

Memory routing is useful in environments that are not a browser or when you do not want components to interact with the URL.

<!-- ::start:framework -->

# React

```ts
import { createMemoryHistory, createRouter } from '@tanstack/react-router'

const memoryHistory = createMemoryHistory({
  initialEntries: ['/'], // Pass your initial url
})

const router = createRouter({ routeTree, history: memoryHistory })
```

# Solid

```ts
import { createMemoryHistory, createRouter } from '@tanstack/solid-router'

const memoryHistory = createMemoryHistory({
  initialEntries: ['/'], // Pass your initial url
})

const router = createRouter({ routeTree, history: memoryHistory })
```

<!-- ::end:framework -->

## Moving Through the History

The router's history instance is available as `router.history`. Like the browser's history, it can move to entries the user has already visited:

- `back()` goes to the previous entry.
- `forward()` goes to the next entry.
- `go(delta)` moves `delta` entries. A negative number goes back and a positive number goes forward, so `go(-1)` moves to the same entry as `back()`.

Each of them takes an optional `{ ignoreBlocker: true }` object to skip any [navigation blockers](./navigation-blocking.md).

```ts
const router = useRouter()

router.history.back()
router.history.forward()
router.history.go(-2) // two entries back
router.history.go(1, { ignoreBlocker: true })
```

Refer to the [SSR Guide](./ssr.md#automatic-server-history) for usage on the server for server-side rendering.
