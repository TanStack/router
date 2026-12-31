// @vitest-environment node
import { createMemoryHistory } from '@tanstack/history'
import { describe, expect, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { LocationRewrite } from '../src'

// https://github.com/TanStack/router/issues/8936
describe('an app on a custom scheme, for example in Tauri or Capacitor', () => {
  const setup = (origin: string, options: { rewrite?: LocationRewrite }) => {
    const rootRoute = new BaseRootRoute({})
    const postsRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
    })
    return createTestRouter({
      routeTree: rootRoute.addChildren([postsRoute]),
      history: createMemoryHistory({ initialEntries: ['/app/posts'] }),
      basepath: '/app',
      origin,
      ...options,
    })
  }
  const german: LocationRewrite = {
    input: ({ url }) => {
      url.pathname = url.pathname.replace(/^\/de/, '')
      return url
    },
    output: ({ url }) => {
      url.pathname = `/de${url.pathname}`
      return url
    },
  }

  test.each([
    'tauri://localhost',
    'tauri://localhost:7644',
    'capacitor://localhost',
    'app://-',
  ])('links to its own pages on %s', (origin) => {
    expect(setup(origin, {}).buildLocation({ to: '/posts' })).toMatchObject({
      publicHref: '/app/posts',
      external: false,
    })
    expect(
      setup(origin, { rewrite: german }).buildLocation({ to: '/posts' }),
    ).toMatchObject({ publicHref: '/app/de/posts', external: false })
  })

  test.each([
    ['tauri://localhost', 'tauri://other/posts'],
    ['tauri://localhost', 'tauri://localhost:7644/posts'],
    ['tauri://localhost', 'tauri://user@localhost/posts'],
    ['tauri://localhost', 'tauri://localhost.example/posts'],
    ['tauri://localhost', 'other://localhost/posts'],
    ['tauri://localhost', 'https://localhost/posts'],
    ['https://app.example', 'http://app.example/posts'],
    ['https://app.example', 'https://app.example:8443/posts'],
    ['https://app.example', 'https://app.example.evil.example/posts'],
    ['https://app.example', 'https://user:password@app.example/posts'],
    // Its origin is that of the app.
    ['https://app.example', 'blob:https://app.example/posts'],
  ])('leaves %s for a page that is rewritten to %s', (origin, target) => {
    const router = setup(origin, { rewrite: { output: () => target } })
    const location = router.buildLocation({ to: '/posts' })

    expect(location.external).toBe(true)
    expect(location.publicHref).toBe(
      new URL(target).protocol === 'blob:'
        ? target
        : target.replace('/posts', '/app/posts'),
    )
  })
})
