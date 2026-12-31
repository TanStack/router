---
title: How to Set Up Testing with Code-Based Routing
---

This guide sets up [Vitest](https://vitest.dev/guide/) and [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/) for an app with code-based routes. It shows how to test pages, links, search params, loaders, redirects and single components.

> **Using File-Based Routing?** Start with [How to Test File-Based Routing](./test-file-based-routing.md). Only the setup differs, the tests are the same.

> **Using TanStack Start?** Start's Vite plugin has to compile your tests. See [Testing](../../start/framework/react/guide/testing.md) in the Start docs.

## Quick Start

Open your real route tree at a URL, use the page like a visitor, and check what is on the screen:

```tsx
test('a link leads to the posts', async () => {
  const { router, user } = renderApp('/')

  await user.click(await screen.findByRole('link', { name: 'Posts' }))

  expect(
    await screen.findByRole('heading', { name: 'Posts, page 1' }),
  ).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/posts')
})
```

`renderApp` is a small helper that you write in step 3. It creates a router with a memory history, which takes the place of the browser's address bar. You don't need to mock the router.

---

## 1. Set Up Vitest

Install the packages:

```bash
npm install -D vitest jsdom @testing-library/react @testing-library/dom @testing-library/jest-dom @testing-library/user-event
```

Create the configuration:

```ts title="vitest.config.ts"
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    dir: './src',
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
```

`dir` keeps Vitest away from the browser tests of step 10. Without it, Vitest runs them as well and fails with `Playwright Test did not expect test() to be called here`.

Create the setup file, which runs before every test file:

```ts title="src/test/setup.ts"
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
})

// The router scrolls to the top after a navigation. jsdom cannot scroll.
window.scrollTo = vi.fn()
```

`cleanup` removes the rendered app after each test. Without it, a test also finds the links and headings of the test before.

## 2. Export the Route Tree

Every test creates its own router, so export the route tree as well as the router. If your routes use a router context, export its type, too. This is the app that the tests of this guide open:

```tsx title="src/router.tsx"
import {
  Link,
  Outlet,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from '@tanstack/react-router'

export interface RouterContext {
  user: { name: string } | null
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <>
      <nav>
        <Link to="/">Home</Link>
        <Link to="/posts" search={{ page: 1 }}>
          Posts
        </Link>
      </nav>
      <Outlet />
    </>
  ),
  notFoundComponent: () => <h1>Page not found</h1>,
})

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: () => <h1>Home</h1>,
})

const postsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts',
  validateSearch: (search) => ({ page: Number(search.page) || 1 }),
  component: PostsPage,
})

function PostsPage() {
  const { page } = postsRoute.useSearch()
  return (
    <>
      <h1>Posts, page {page}</h1>
      <Link from="/posts" search={{ page: page + 1 }}>
        Next page
      </Link>
    </>
  )
}

export const routeTree = rootRoute.addChildren([homeRoute, postsRoute])

export const router = createRouter({ routeTree, context: { user: null } })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
```

## 3. Write a Helper That Opens the App

```tsx title="src/test/render-app.tsx"
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from '@tanstack/react-router'
import { routeTree } from '../router'
import type { RouterContext } from '../router'

/** Opens the app at a URL, like a visitor who follows a link to it. */
export function renderApp(
  url: string,
  context: RouterContext = { user: null },
) {
  const router = createRouter({
    routeTree,
    context,
    history: createMemoryHistory({ initialEntries: [url] }),
    // Show pending components at once, and only as long as something loads.
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })
  render(<RouterProvider router={router} />)

  return { router, user: userEvent.setup() }
}
```

The two pending options keep the tests fast. By default, a pending component appears after one second and then stays for at least half a second. With `0` for both, it appears at once and leaves as soon as the data is there. Always set both: with `defaultPendingMs: 0` alone, every loader of a route with a pending component takes at least half a second.

If your app passes more options to `createRouter`, for example `defaultErrorComponent`, pass them here, too.

## 4. Test Pages and Links

```tsx title="src/test/navigation.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from './render-app'

test('opens the home page', async () => {
  renderApp('/')

  expect(
    await screen.findByRole('heading', { name: 'Home' }),
  ).toBeInTheDocument()
})

test('a link leads to the posts', async () => {
  const { router, user } = renderApp('/')

  await user.click(await screen.findByRole('link', { name: 'Posts' }))

  expect(
    await screen.findByRole('heading', { name: 'Posts, page 1' }),
  ).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/posts')
})

test('an unknown URL shows the not-found page', async () => {
  renderApp('/unknown')

  expect(
    await screen.findByRole('heading', { name: 'Page not found' }),
  ).toBeInTheDocument()
})
```

Run the tests with `npx vitest`. In a terminal, it keeps running and repeats the affected tests after every change. `npx vitest run` runs them once.

The router loads a route before it renders it, so the page is not there yet when `render` returns. Use `findBy…` for the first query of a test and after every navigation, because it waits. `getBy…` looks only once.

Test a button that calls `navigate()` in the same way: click it and look for the new page. To change the page without a click, call `await router.navigate({ to: '/posts' })` in the test.

## 5. Test Search Params

The posts page reads its number from the URL, and its link changes it. Open the page with search params to test both:

```tsx title="src/test/search.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from './render-app'

test('the link to the next page changes the URL', async () => {
  const { router, user } = renderApp('/posts?page=2')

  await user.click(await screen.findByRole('link', { name: 'Next page' }))

  expect(
    await screen.findByRole('heading', { name: 'Posts, page 3' }),
  ).toBeInTheDocument()
  expect(router.state.location.search).toEqual({ page: 3 })
})

test('an invalid page falls back to the first one', async () => {
  renderApp('/posts?page=abc')

  expect(
    await screen.findByRole('heading', { name: 'Posts, page 1' }),
  ).toBeInTheDocument()
})
```

## 6. Test Loaders

Mock the function that fetches the data and let the loader itself run. Then the test also covers the params, the pending component and the error component of the route. This function fetches a post:

```ts title="src/api.ts"
export interface Post {
  id: string
  title: string
}

export async function fetchPost(id: string): Promise<Post> {
  const response = await fetch(`https://api.example.com/posts/${id}`)
  if (!response.ok) {
    throw new Error('Post not found')
  }
  return response.json()
}
```

Load it in a new route, and add the route to the route tree of step 2:

```tsx title="src/router.tsx"
import { fetchPost } from './api'

const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$postId',
  loader: ({ params }) => fetchPost(params.postId),
  component: PostPage,
  pendingComponent: () => <p>Loading the post...</p>,
  errorComponent: ({ error }) => (
    <p role="alert">{error instanceof Error ? error.message : String(error)}</p>
  ),
})

function PostPage() {
  const post = postRoute.useLoaderData()
  return <h1>{post.title}</h1>
}

export const routeTree = rootRoute.addChildren([
  homeRoute,
  postsRoute,
  postRoute,
])
```

Each test decides what the mocked function returns:

```tsx title="src/test/post.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { fetchPost } from '../api'
import { renderApp } from './render-app'

// Replaces every function that the module exports with a mock.
vi.mock('../api')

test('shows the post that the loader fetches', async () => {
  vi.mocked(fetchPost).mockResolvedValue({ id: '7', title: 'Hello Router' })
  renderApp('/posts/7')

  expect(
    await screen.findByRole('heading', { name: 'Hello Router' }),
  ).toBeInTheDocument()
  expect(fetchPost).toHaveBeenCalledWith('7')
})

test('shows the pending component while the loader runs', async () => {
  vi.mocked(fetchPost).mockReturnValue(new Promise(() => {}))
  renderApp('/posts/7')

  expect(await screen.findByText('Loading the post...')).toBeInTheDocument()
})

test('shows the error component when the loader fails', async () => {
  vi.mocked(fetchPost).mockRejectedValue(new Error('Post not found'))
  renderApp('/posts/7')

  expect(await screen.findByRole('alert')).toHaveTextContent('Post not found')
})
```

The last test passes, but it also prints the error to the console.

## 7. Test Redirects

The account page sends visitors without an account to the login page. Import `redirect` from `@tanstack/react-router`, too, and add both routes:

```tsx title="src/router.tsx"
const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/account',
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: '/login' })
    }
    return { user: context.user }
  },
  component: AccountPage,
})

function AccountPage() {
  const { user } = accountRoute.useRouteContext()
  return <h1>Hello {user.name}</h1>
}

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/login',
  component: () => <h1>Log in</h1>,
})

export const routeTree = rootRoute.addChildren([
  homeRoute,
  postsRoute,
  postRoute,
  accountRoute,
  loginRoute,
])
```

The router context is the second argument of `renderApp`, so a test can sign in a user without a mock:

```tsx title="src/test/account.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from './render-app'

test('sends visitors without an account to the login page', async () => {
  const { router } = renderApp('/account')

  expect(
    await screen.findByRole('heading', { name: 'Log in' }),
  ).toBeInTheDocument()
  expect(router.state.location.pathname).toBe('/login')
})

test('shows the account of the user', async () => {
  renderApp('/account', { user: { name: 'Ada' } })

  expect(
    await screen.findByRole('heading', { name: 'Hello Ada' }),
  ).toBeInTheDocument()
})
```

## 8. Test Routes That Use TanStack Query

Suppose your app also uses [TanStack Query](../integrations/query.md) (`@tanstack/react-query`): the loader of step 6 fills its cache, and the page reads from it. The router gets the `QueryClient` through its context:

```tsx title="src/router.tsx"
import {
  QueryClient,
  queryOptions,
  useSuspenseQuery,
} from '@tanstack/react-query'

export interface RouterContext {
  user: { name: string } | null
  queryClient: QueryClient
}

const postOptions = (postId: string) =>
  queryOptions({
    queryKey: ['posts', postId],
    queryFn: () => fetchPost(postId),
  })

const postRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/posts/$postId',
  loader: ({ context, params }) =>
    context.queryClient.query({
      ...postOptions(params.postId),
      // Use the cached post if there is one.
      staleTime: 'static',
    }),
  component: PostPage,
  pendingComponent: () => <p>Loading the post...</p>,
  errorComponent: ({ error }) => (
    <p role="alert">{error instanceof Error ? error.message : String(error)}</p>
  ),
})

function PostPage() {
  const { postId } = postRoute.useParams()
  const { data: post } = useSuspenseQuery(postOptions(postId))
  return <h1>{post.title}</h1>
}

export const queryClient = new QueryClient()

export const router = createRouter({
  routeTree,
  context: { user: null, queryClient },
})
```

Your app passes the same `queryClient` to a `<QueryClientProvider>` around the `<RouterProvider>`.

Give every test its own `QueryClient`. Otherwise it gets the cached data of the test before:

```tsx title="src/test/render-app.tsx"
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from '@tanstack/react-router'
import { routeTree } from '../router'
import type { RouterContext } from '../router'

/** Opens the app at a URL, like a visitor who follows a link to it. */
export function renderApp(
  url: string,
  context: Omit<RouterContext, 'queryClient'> = { user: null },
) {
  const queryClient = new QueryClient({
    // A failed request shows its error at once.
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    context: { ...context, queryClient },
    history: createMemoryHistory({ initialEntries: [url] }),
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  return { router, user: userEvent.setup() }
}
```

Turn off retries as well. `useSuspenseQuery` and `useQuery` repeat a failed request three times with growing pauses, so a test of their error would time out. The tests of step 6 stay as they are.

## 9. Test a Single Component

A component with a `<Link>` or a router hook needs a router around it, but none of your routes. Render it as the root route of a small router:

```tsx title="src/test/render-with-router.tsx"
import { render } from '@testing-library/react'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'

/** Renders a component that needs a router, but none of your routes. */
export function renderWithRouter(ui: ReactNode) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => ui }),
    history: createMemoryHistory(),
  })
  render(<RouterProvider router={router} />)

  return router
}
```

```tsx title="src/components/PostLink.tsx"
import { Link } from '@tanstack/react-router'
import type { Post } from '../api'

export function PostLink({ post }: { post: Post }) {
  return (
    <Link to="/posts/$postId" params={{ postId: post.id }}>
      {post.title}
    </Link>
  )
}
```

```tsx title="src/components/PostLink.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderWithRouter } from '../test/render-with-router'
import { PostLink } from './PostLink'

test('links to the post', async () => {
  renderWithRouter(<PostLink post={{ id: '7', title: 'Hello Router' }} />)

  expect(
    await screen.findByRole('link', { name: 'Hello Router' }),
  ).toHaveAttribute('href', '/posts/7')
})
```

A component that reads the params or the data of a route needs this route. Test it with `renderApp` on a URL of the route.

## 10. Test in a Real Browser

jsdom has no layout, cannot scroll and does not run your production build. Test these things and the browser's Back button with [Playwright](https://playwright.dev/docs/intro):

```bash
npm install -D @playwright/test
npx playwright install chromium
```

```ts title="playwright.config.ts"
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Test what you deploy: the built app.
    command: 'npx vite build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
  },
})
```

```ts title="e2e/navigation.spec.ts"
import { expect, test } from '@playwright/test'

test('Back returns to the page before', async ({ page }) => {
  await page.goto('/posts?page=2')
  await page.getByRole('link', { name: 'Next page' }).click()
  await expect(page).toHaveURL('/posts?page=3')

  await page.goBack()
  await expect(
    page.getByRole('heading', { name: 'Posts, page 2' }),
  ).toBeVisible()
})

test('a redirect replaces the URL', async ({ page }) => {
  await page.goto('/account')
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
  await expect(page).toHaveURL('/login')
})
```

Run these tests with `npx playwright test`. Playwright builds and serves the app first. If something else already uses the port, it stops with an error, so you never test an old build by accident.

## With Solid

The setup and the tests are the same for Solid, except for this:

- Import from `@tanstack/solid-router` and `@tanstack/solid-query`.
- Install `@solidjs/testing-library` in place of `@testing-library/react` and `@testing-library/dom`. `render`, `screen` and `cleanup` come from there.
- Use the plugin `vite-plugin-solid` in `vitest.config.ts`.
- `render` takes a function: `render(() => <RouterProvider router={router} />)`. Let `renderWithRouter` take one, too. Its parameter is `ui: () => JSX.Element`, the root route gets `component: ui`, and the test calls `renderWithRouter(() => <PostLink … />)`.
- The hooks of the router return accessors, so your components read `post().title` in place of `post.title`.
- With TanStack Query, read the data with `useQuery`, because Solid Query has no `useSuspenseQuery`. Give the query a `staleTime`. Without it, the page fetches the post again when it appears and leaves the document for a moment, so `toBeInTheDocument()` can fail for a heading that `findBy…` has just found.

## Common Problems

### A Link or Heading Is Not Found

```
Unable to find an accessible element with the role "link" and name "Posts"
```

The route is still loading. Wait for the element:

```tsx
await user.click(await screen.findByRole('link', { name: 'Posts' }))
```

If `findBy…` does not find it either, look at the document that Testing Library prints below the message. It shows what your app renders instead, for example an error component or another page. `router.state.location.pathname` is the path of that page.

### A Test Finds the App of the Test Before

```
Found multiple elements with the role "link" and name "Posts"
```

The app of the test before is still in the document. A click can also go to a link of that app, and then your router stays where it is: `expected '/' to be '/posts'`. Call `cleanup()` after each test, like the setup file of step 1.

### A Component Has No Router

```
Warning: useRouter must be used inside a <RouterProvider> component!
TypeError: Cannot read properties of null (reading 'isServer')
```

The test renders a component with a `<Link>` or a router hook on its own. Use `renderWithRouter` of step 9. Children of `<RouterProvider>` don't help, because it only renders the routes of its router.

### A Route Hook Finds No Match

The page shows "Something went wrong!" with this error:

```
Invariant failed: Could not find an active match from "/posts/$postId"
```

The component reads from a route that is not on the screen, for example with `getRouteApi('/posts/$postId').useLoaderData()`. Open a URL of this route with `renderApp`.

### Tests Are Slow

A test of a route with a pending component takes half a second or longer. Set both `defaultPendingMs: 0` and `defaultPendingMinMs: 0`, see step 3.

---

## Common Next Steps

After setting up your tests, you might want to:

- [Set Up Basic Authentication](./setup-authentication.md) and test who can open which page
- [Validate Search Parameters](./validate-search-params.md) and test what happens with invalid ones
- [Debug Router Issues](./debug-router-issues.md) that a test has found

## Related Resources

- [Router Context](../guide/router-context.md) - Pass a user, a client or other dependencies to your routes
- [Data Loading](../guide/data-loading.md) - Pending components, error components and caching
- [History Types](../guide/history-types.md) - More about the memory history
- [About Queries](https://testing-library.com/docs/queries/about/) - `getBy…`, `findBy…` and `queryBy…` of Testing Library
- [Mocking Modules](https://vitest.dev/guide/mocking/modules) - More about `vi.mock`
