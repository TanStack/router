---
title: Route Matching
---

Route matching follows a consistent and predictable pattern. This guide will explain how route trees are matched.

When TanStack Router processes your route tree, all of your routes are automatically sorted to match the most specific routes first. This means that regardless of the order your route tree is defined, routes will always be sorted in this order:

- Index Route
- Static Routes (most specific to least specific)
- Dynamic Routes (longest to shortest)
- Splat/Wildcard Routes

Consider the following pseudo route tree:

```
Root
  - blog
    - $postId
    - /
    - new
  - /
  - *
  - about
  - about/us
```

After sorting, this route tree will become:

```
Root
  - /
  - about/us
  - about
  - blog
    - /
    - new
    - $postId
  - *
```

This final order represents the order in which routes will be matched based on specificity.

Using that route tree, let's follow the matching process for a few different URLs:

- `/blog`
  ```
  Root
    ❌ /
    ❌ about/us
    ❌ about
    ⏩ blog
      ✅ /
      - new
      - $postId
    - *
  ```
- `/blog/my-post`
  ```
  Root
    ❌ /
    ❌ about/us
    ❌ about
    ⏩ blog
      ❌ /
      ❌ new
      ✅ $postId
    - *
  ```
- `/`
  ```
  Root
    ✅ /
    - about/us
    - about
    - blog
      - /
      - new
      - $postId
    - *
  ```
- `/not-a-route`
  ```
  Root
    ❌ /
    ❌ about/us
    ❌ about
    ❌ blog
      - /
      - new
      - $postId
    ✅ *
  ```

## Resolving a pathname without a router

> **Experimental:** `createRouteResolver` is subject to change.

Use `createRouteResolver` when you need the route definition, but not a router, history, or loaded matches. Import it from your framework's router package and create the resolver once for your route tree.

<!-- ::start:framework -->

# React

```ts
import { createRouteResolver } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

const resolveRoute = createRouteResolver({ routeTree })
```

# Solid

```ts
import { createRouteResolver } from '@tanstack/solid-router'
import { routeTree } from './routeTree.gen'

const resolveRoute = createRouteResolver({ routeTree })
```

# Vue

```ts
import { createRouteResolver } from '@tanstack/vue-router'
import { routeTree } from './routeTree.gen'

const resolveRoute = createRouteResolver({ routeTree })
```

<!-- ::end:framework -->

Call the resolver with a pathname to read the selected route's template and metadata:

```ts
const route = resolveRoute('/blog/my-post')

route?.fullPath // '/blog/$postId'
route?.options.staticData
```

Pass the router's decoded pathname, after basepath removal and input rewrites, without a query string or hash. For example, use `/café` instead of `/caf%C3%A9`, but keep encoded separators like `%2F` intact. If you set `caseSensitive` on the router, pass the same value to the resolver.

The resolver follows the router's [parameter parsing rules](../guide/path-params.md) and can return a parent route when only part of the path matches. It returns `undefined` when no route matches. A result does not guarantee an exact match or a successful response. The resolver doesn't run search validation, `beforeLoad`, or loaders.

The result is the original route definition. Follow `parentRoute` to read ancestor metadata. Don't store request-specific data on these shared objects. Finish configuring the tree before creating the resolver. On the production server, the first tree and case-sensitivity setting share the router's bounded match cache.
