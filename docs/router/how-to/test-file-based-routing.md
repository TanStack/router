---
title: How to Test Router with File-Based Routing
---

This guide sets up [Vitest](https://vitest.dev/guide/) and [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/) for an app with file-based routes. It shows how to test your route files with the generated route tree, where to put the tests, and how to keep them fast in a large app.

> **Using TanStack Start?** Start's Vite plugin has to compile your tests. See [Testing](../../start/framework/react/guide/testing.md) in the Start docs.

## Quick Start

Add the router plugin to your Vitest config, open the generated route tree at a URL, and check what is on the screen:

```tsx
test('shows the account of the user', async () => {
  renderApp('/account', { user: { name: 'Ada' } })

  expect(
    await screen.findByRole('heading', { name: 'Hello Ada' }),
  ).toBeInTheDocument()
})
```

`renderApp` is a small helper that you write in step 2. You don't need to mock the router, and you don't need to test the generated file itself.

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
import { tanstackRouter } from '@tanstack/router-plugin/vite'

export default defineConfig({
  plugins: [
    // Generates src/routeTree.gen.ts when the tests start. Use the same options
    // as in your vite.config.ts.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
  ],
  test: {
    dir: './src',
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
```

The plugin generates the route tree when Vitest starts and keeps it up to date while Vitest watches.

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

## 2. Write a Helper That Opens the App

Every test creates its own router from the generated route tree. A memory history takes the place of the browser's address bar:

```tsx title="src/test/render-app.tsx"
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  RouterProvider,
  createMemoryHistory,
  createRouter,
} from '@tanstack/react-router'
import { routeTree } from '../routeTree.gen'
import type { RouterContext } from '../routes/__root'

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

The context belongs to the root route of the examples:

```tsx title="src/routes/__root.tsx"
import {
  Link,
  Outlet,
  createRootRouteWithContext,
} from '@tanstack/react-router'

export interface RouterContext {
  user: { name: string } | null
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: () => <h1>Page not found</h1>,
})

function RootLayout() {
  return (
    <>
      <nav>
        <Link to="/">Home</Link>
        <Link to="/account">Account</Link>
      </nav>
      <Outlet />
    </>
  )
}
```

If your routes have no context, leave out both the parameter and the option. [Set Up Testing with Code-Based Routing](./setup-testing.md#3-write-a-helper-that-opens-the-app) explains the two pending options and what else to pass here.

## 3. Test Your Route Files

A layout route sends visitors without an account to the login page, and the page below it greets the user:

```tsx title="src/routes/_signed-in.tsx"
import { Outlet, createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_signed-in')({
  beforeLoad: ({ context }) => {
    if (!context.user) {
      throw redirect({ to: '/login' })
    }
    return { user: context.user }
  },
  component: Outlet,
})
```

```tsx title="src/routes/_signed-in.account.tsx"
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_signed-in/account')({
  component: AccountPage,
})

function AccountPage() {
  const { user } = Route.useRouteContext()
  return <h1>Hello {user.name}</h1>
}
```

The home page and the login page are ordinary route files:

```tsx title="src/routes/index.tsx"
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: () => <h1>Home</h1>,
})
```

```tsx title="src/routes/login.tsx"
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/login')({
  component: () => <h1>Log in</h1>,
})
```

The tests only know URLs. You can rename or split your route files, and they still pass:

```tsx title="src/test/account.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { renderApp } from './render-app'

test('sends visitors without an account to the login page', async () => {
  const { router, user } = renderApp('/')

  await user.click(await screen.findByRole('link', { name: 'Account' }))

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

Run the tests with `npx vitest`. In a terminal, it keeps running and repeats the affected tests after every change. `npx vitest run` runs them once.

Pages, links, search params, pending and error components work the same way. [Set Up Testing with Code-Based Routing](./setup-testing.md#4-test-pages-and-links) has an example for each of them.

## 4. Test Loaders and `getRouteApi`

This route loads a post, and a component in another file shows it:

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

```tsx title="src/routes/posts.$postId.tsx"
import { createFileRoute } from '@tanstack/react-router'
import { fetchPost } from '../api'
import { PostTitle } from '../components/PostTitle'

export const Route = createFileRoute('/posts/$postId')({
  loader: ({ params }) => fetchPost(params.postId),
  component: PostTitle,
})
```

```tsx title="src/components/PostTitle.tsx"
import { getRouteApi } from '@tanstack/react-router'

const route = getRouteApi('/posts/$postId')

export function PostTitle() {
  const post = route.useLoaderData()
  return <h1>{post.title}</h1>
}
```

A route hook only works while its route is on the screen, so you cannot render `PostTitle` on its own. Open a URL of the route and mock the function that fetches the data:

```tsx title="src/test/post.test.tsx"
import { screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { fetchPost } from '../api'
import { renderApp } from './render-app'

vi.mock('../api')

test('shows the post that the loader fetches', async () => {
  vi.mocked(fetchPost).mockResolvedValue({ id: '7', title: 'Hello Router' })
  renderApp('/posts/7')

  expect(
    await screen.findByRole('heading', { name: 'Hello Router' }),
  ).toBeInTheDocument()
  expect(fetchPost).toHaveBeenCalledWith('7')
})
```

## 5. Keep Tests out of the Routes Folder

The plugin treats every file in `src/routes` as a route. It warns about a test file, and it fills an empty one with the code of a route. To keep a test next to its route anyway, use one of these:

- Start its name with `-`, for example `src/routes/-account.test.tsx`.
- Ignore all test files. Set this in `vite.config.ts` and in `vitest.config.ts`:

  ```ts
  tanstackRouter({
    target: 'react',
    autoCodeSplitting: true,
    routeFileIgnorePattern: '\\.test\\.',
  })
  ```

## 6. Keep Tests Fast in a Large App

Every test file that imports the route tree imports all of your route files. To keep that cheap:

- Turn on `autoCodeSplitting` in `vitest.config.ts`, too. A test then only loads the components of the routes that it opens.
- Test components that need none of your routes with [a small router of their own](./setup-testing.md#9-test-a-single-component). Such a test does not import the route tree.
- Put the tests that open the app into a few files. Vitest loads the route tree again for each file.

## With Solid

The setup and the tests are the same for Solid, except for the differences in [Set Up Testing with Code-Based Routing](./setup-testing.md#with-solid) and the option `target: 'solid'` of the router plugin.

## Common Problems

### The Route Tree Is Missing

```
Error: Failed to resolve import "../routeTree.gen" from "src/test/render-app.tsx". Does the file exist?
```

Nothing has generated the route tree yet. Add the router plugin to `vitest.config.ts`, as in step 1, and [commit the generated file](../faq.md#should-i-commit-my-routetreegents-file-into-git). A type check needs it, too, and in CI that often runs before the tests.

### A New Route Is Not Found

The test shows your not-found page, although the route file exists. The route tree is out of date, because the plugin is missing in `vitest.config.ts` or looks into another `routesDirectory` than the one in `vite.config.ts`. If that folder does not exist, you also see `ENOENT: no such file or directory, scandir`.

### A Test File Is Treated as a Route

```
Warning: Route file "…/src/routes/account.test.tsx" does not export a Route. This file will not be included in the route tree.
```

Move the test out of the routes folder, or let the plugin ignore it. See step 5.

[Set Up Testing with Code-Based Routing](./setup-testing.md#common-problems) covers problems that don't depend on route files, for example a link that is not found.

---

## Common Next Steps

After setting up your tests, you might want to:

- [Set Up Testing with Code-Based Routing](./setup-testing.md) to see more kinds of tests, including TanStack Query and Playwright
- [Set Up Basic Authentication](./setup-authentication.md) and test who can open which page
- [Debug Router Issues](./debug-router-issues.md) that a test has found

## Related Resources

- [File-Based Routing](../routing/file-based-routing.md) - How route files become routes
- [File Naming Conventions](../routing/file-naming-conventions.md) - All prefixes and suffixes of route files
- [Automatic Code Splitting](../guide/automatic-code-splitting.md) - What `autoCodeSplitting` splits
- [Mocking Modules](https://vitest.dev/guide/mocking/modules) - More about `vi.mock`
