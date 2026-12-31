import { describe, expect, test, vi } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'
import type { LocationRewrite, RouteMask } from '../src'

describe('buildLocation - route masks', () => {
  const setup = (routeMasks?: Array<RouteMask<any>>) => {
    const rootRoute = new BaseRootRoute({})
    const photoRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$photoId',
    })

    const modalRoute = new BaseRoute({
      getParentRoute: () => photoRoute,
      path: '/modal',
    })

    const postsRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
    })

    const postRoute = new BaseRoute({
      getParentRoute: () => postsRoute,
      path: '/$postId',
    })

    const infoRoute = new BaseRoute({
      getParentRoute: () => postRoute,
      path: '/info',
    })

    const routeTree = rootRoute.addChildren([
      photoRoute.addChildren([modalRoute]),
      postsRoute.addChildren([postRoute.addChildren([infoRoute])]),
    ])

    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory(),
      routeMasks,
    })

    return router
  }

  test('should not create maskedLocation when no mask matches', () => {
    const router = setup()

    const location = router.buildLocation({
      to: '/photos/$photoId/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeUndefined()
    expect(location.pathname).toBe('/photos/123/modal')
  })

  test('should not create maskedLocation when routeMasks is empty', () => {
    const router = setup([])

    const location = router.buildLocation({
      to: '/photos/$photoId/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeUndefined()
    expect(location.pathname).toBe('/photos/123/modal')
  })

  test('should find and apply mask when pathname matches', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: true,
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/photos/123')
    expect(location.pathname).toBe('/photos/123/modal')
  })

  test('should prefer an explicit mask over a configured route mask', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: () => {
          throw new Error('Configured mask should not be applied')
        },
      },
    ]
    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/$photoId/modal',
      params: { photoId: '123' },
      mask: { to: '/posts' },
    })

    expect(location.pathname).toBe('/photos/123/modal')
    expect(location.maskedLocation?.pathname).toBe('/posts')
  })

  test('should set params to {} when maskParams is false', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/posts',
        params: false,
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/posts')
    // The masked location should have no params since maskParams is false
    expect(location.maskedLocation!.href).toBe('/posts')
  })

  test('should set params to {} when maskParams is null', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/posts',
        params: null,
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/posts')
    expect(location.maskedLocation!.href).toBe('/posts')
  })

  test('should use matched params when maskParams is true', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: true,
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/photos/123')
    // The photoId param should be preserved from the matched params
    expect(location.maskedLocation!.href).toBe('/photos/123')
  })

  test('should use matched params when maskParams is undefined', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        // params is undefined, which should default to true behavior
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/photos/123')
    expect(location.maskedLocation!.href).toBe('/photos/123')
  })

  test('should call function when maskParams is a function', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/posts/$postId',
        params: (prev: any) => ({
          postId: prev.photoId,
        }),
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/posts/123')
    // The function should have transformed photoId to postId
    expect(location.maskedLocation!.href).toBe('/posts/123')
  })

  test('should merge object params when maskParams is an object', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: {
          photoId: '456', // Override the matched param
        },
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    // The object params should override the matched params
    expect(location.maskedLocation!.pathname).toBe('/photos/456')
    expect(location.maskedLocation!.href).toBe('/photos/456')
  })

  test('should merge object params with matched params', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/posts/$postId/info',
        to: '/posts/$postId',
        params: true, // Use matched params directly
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/posts/123/info',
      params: { postId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/posts/123')
    expect(location.maskedLocation!.href).toBe('/posts/123')
  })

  test('should use first matching mask when multiple masks exist', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: true,
      },
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/posts',
        params: false,
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    // Should use the first matching mask
    expect(location.maskedLocation!.pathname).toBe('/photos/123')
  })

  test('should pass through other mask properties (search, hash, state)', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: true,
        search: { filter: 'recent' },
        hash: 'section1',
        state: { modal: true },
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/photos/123')
    expect(location.maskedLocation!.search).toEqual({ filter: 'recent' })
    // Hash property stores the value without #, but href includes it
    expect(location.maskedLocation!.hash).toBe('section1')
    expect(location.maskedLocation!.href).toContain('#section1')
    expect(location.maskedLocation!.state).toEqual({ modal: true })
  })

  test('should handle mask with function params that receives matched params', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/posts/$postId/info',
        to: '/posts/$postId',
        params: (prev: any) => {
          // Function receives the matched params from the pathname
          expect(prev.postId).toBe('123')
          return {
            postId: prev.postId,
          }
        },
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/posts/123/info',
      params: { postId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/posts/123')
  })

  test('should not match mask when pathname does not match mask from pattern', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/photos/$photoId',
        params: true,
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/posts/123/info',
      params: { postId: '123' },
    })

    // Should not match the mask since pathname doesn't match
    expect(location.maskedLocation).toBeUndefined()
    expect(location.pathname).toBe('/posts/123/info')
  })

  test('should not match a mask above the pathname', () => {
    const router = setup([
      { routeTree: null as any, from: '/photos/$photoId', to: '/posts' },
    ])

    expect(
      router.buildLocation({ to: '/photos/1/modal' }).maskedLocation,
    ).toBeUndefined()
    expect(router.buildLocation({ to: '/photos/1' }).maskedLocation?.href).toBe(
      '/posts',
    )
  })

  test('should not match a mask with a malformed pathname', () => {
    const router = setup([
      { routeTree: null as any, from: '/photos/$photoId', to: '/posts' },
    ])

    expect(router.buildLocation({ to: '/photos/%ZZ' })).toMatchObject({
      pathname: '/photos/%ZZ',
      maskedLocation: undefined,
    })
  })

  test('should handle mask with complex param transformation', () => {
    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$photoId/modal',
        to: '/posts/$postId',
        params: (prev: any) => ({
          postId: `photo-${prev.photoId}`,
        }),
      },
    ]

    const router = setup(routeMasks)

    const location = router.buildLocation({
      to: '/photos/123/modal',
      params: { photoId: '123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/posts/photo-123')
  })

  test('should transform params when original and masked routes have different param names', () => {
    const rootRoute = new BaseRootRoute({})
    const photoPrivateRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$privateId',
    })
    const detailsRoute = new BaseRoute({
      getParentRoute: () => photoPrivateRoute,
      path: '/details',
    })
    const photoPublicRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$publicId',
    })
    const routeTree = rootRoute.addChildren([
      photoPrivateRoute.addChildren([detailsRoute]),
      photoPublicRoute,
    ])

    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$privateId/details',
        to: '/photos/$publicId',
        params: (prev: any) => ({
          publicId: prev.privateId, // Transform privateId to publicId
        }),
      },
    ]

    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory(),
      routeMasks,
    })

    const location = router.buildLocation({
      to: '/photos/abc123/details',
      params: { privateId: 'abc123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/photos/abc123')
    expect(location.pathname).toBe('/photos/abc123/details')
  })

  test('should handle param name transformation with object params', () => {
    const rootRoute = new BaseRootRoute({})
    const photoPrivateRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$privateId',
    })
    const detailsRoute = new BaseRoute({
      getParentRoute: () => photoPrivateRoute,
      path: '/details',
    })
    const photoPublicRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$publicId',
    })
    const routeTree = rootRoute.addChildren([
      photoPrivateRoute.addChildren([detailsRoute]),
      photoPublicRoute,
    ])

    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/photos/$privateId/details',
        to: '/photos/$publicId',
        // Use a function to transform params (objects with function values aren't supported)
        params: (prev: any) => ({
          publicId: prev.privateId, // Transform privateId to publicId
        }),
      },
    ]

    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory(),
      routeMasks,
    })

    const location = router.buildLocation({
      to: '/photos/secret123/details',
      params: { privateId: 'secret123' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/photos/secret123')
  })

  test('should handle multiple params with different names in masked route', () => {
    const rootRoute = new BaseRootRoute({})
    const userRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/users/$userId',
    })
    const postRoute = new BaseRoute({
      getParentRoute: () => userRoute,
      path: '/posts/$postSlug',
    })
    const profileRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/profiles/$profileId',
    })
    const articleRoute = new BaseRoute({
      getParentRoute: () => profileRoute,
      path: '/articles/$articleId',
    })
    const routeTree = rootRoute.addChildren([
      userRoute.addChildren([postRoute]),
      profileRoute.addChildren([articleRoute]),
    ])

    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/users/$userId/posts/$postSlug',
        to: '/profiles/$profileId/articles/$articleId',
        params: (prev: any) => ({
          profileId: prev.userId,
          articleId: prev.postSlug,
        }),
      },
    ]

    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory(),
      routeMasks,
    })

    const location = router.buildLocation({
      to: '/users/john/posts/my-first-post',
      params: { userId: 'john', postSlug: 'my-first-post' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe(
      '/profiles/john/articles/my-first-post',
    )
    expect(location.pathname).toBe('/users/john/posts/my-first-post')
  })

  test('should handle param transformation when masked route requires different param', () => {
    const rootRoute = new BaseRootRoute({})
    const adminUsersRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/admin/users/$userId',
    })
    const publicUsersRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/users/$username',
    })
    const routeTree = rootRoute.addChildren([adminUsersRoute, publicUsersRoute])

    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/admin/users/$userId',
        to: '/users/$username',
        params: (prev: any) => {
          // Simulate looking up username from userId
          return {
            username: `user-${prev.userId}`, // Transform userId to username format
          }
        },
      },
    ]

    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory(),
      routeMasks,
    })

    const location = router.buildLocation({
      to: '/admin/users/42',
      params: { userId: '42' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe('/users/user-42')
    expect(location.pathname).toBe('/admin/users/42')
  })

  test('should handle partial param transformation when some params are kept', () => {
    const rootRoute = new BaseRootRoute({})
    const postRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts/$postId',
    })
    const commentRoute = new BaseRoute({
      getParentRoute: () => postRoute,
      path: '/comments/$commentId',
    })
    const articleRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/articles/$articleId',
    })
    const replyRoute = new BaseRoute({
      getParentRoute: () => articleRoute,
      path: '/replies/$replyId',
    })
    const routeTree = rootRoute.addChildren([
      postRoute.addChildren([commentRoute]),
      articleRoute.addChildren([replyRoute]),
    ])

    const routeMasks: Array<RouteMask<any>> = [
      {
        routeTree: null as any,
        from: '/posts/$postId/comments/$commentId',
        to: '/articles/$articleId/replies/$replyId',
        params: (prev: any) => ({
          articleId: `article-${prev.postId}`,
          replyId: prev.commentId, // Keep commentId as replyId
        }),
      },
    ]

    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory(),
      routeMasks,
    })

    const location = router.buildLocation({
      to: '/posts/5/comments/10',
      params: { postId: '5', commentId: '10' },
    })

    expect(location.maskedLocation).toBeDefined()
    expect(location.maskedLocation!.pathname).toBe(
      '/articles/article-5/replies/10',
    )
  })
})

describe('buildLocation - masks and _fromLocation', () => {
  test.each(['mask', 'routeMasks'] as const)(
    'the %s location builds from _fromLocation like the destination',
    async (kind) => {
      const rootRoute = new BaseRootRoute({})
      const postsRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/posts',
      })
      const photoRoute = new BaseRoute({
        getParentRoute: () => rootRoute,
        path: '/photo',
      })
      const routeTree = rootRoute.addChildren([postsRoute, photoRoute])
      const router = createTestRouter({
        routeTree,
        history: createMemoryHistory({
          initialEntries: ['/posts?page=1#live'],
        }),
        routeMasks:
          kind === 'routeMasks'
            ? [
                {
                  routeTree: null as any,
                  from: '/photo',
                  to: '.',
                  search: true,
                  hash: true,
                },
              ]
            : undefined,
      })
      await router.load()
      const held = router.buildLocation({
        to: '/posts',
        search: { page: 5 },
        hash: 'held',
      })

      const location = router.buildLocation({
        to: '/photo',
        search: true,
        mask:
          kind === 'mask' ? { to: '.', search: true, hash: true } : undefined,
        _fromLocation: held,
      } as any)

      expect(location.href).toBe('/photo?page=5')
      expect(location.maskedLocation?.href).toBe('/posts?page=5#held')
    },
  )
})

describe('buildLocation - masked locations and the static location cache', () => {
  const setup = (routeMasks?: Array<RouteMask<any>>) => {
    const rootRoute = new BaseRootRoute({})
    const postsRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/posts',
    })
    const photoRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photo',
    })
    const photosRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/photos/$photoId',
    })
    const routeTree = rootRoute.addChildren([
      postsRoute,
      photoRoute,
      photosRoute,
    ])
    const router = createTestRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ['/posts'] }),
      routeMasks,
    })
    // Two sources a Link can display, as the router builds them.
    const sources = [1, 2].map((n) =>
      router.buildLocation({
        to: '/photos/$photoId',
        params: { photoId: `${n}` },
        search: { page: n },
        hash: n === 1 ? 'one' : 'two',
        state: { n } as any,
      }),
    )
    // Builds one options object from each source in turn, the way a Link
    // rebuilds its destination when its displayed location changes.
    const buildFromEachSource = (opts: Record<string, unknown>) =>
      sources.map((source) =>
        router.buildLocation(
          Object.assign(opts, {
            _fromLocation: source,
            _built: opts._built ?? [],
          }) as any,
        ),
      )
    return { router, routeTree, buildFromEachSource }
  }

  test('reuses the location of a fixed mask across sources', () => {
    const { buildFromEachSource } = setup()
    const [first, second] = buildFromEachSource({
      to: '/photo',
      search: { id: 1 },
      mask: { to: '/posts', search: { from: 'photo' } },
    })
    expect(first!.maskedLocation!.href).toBe('/posts?from=photo')
    expect(second).toBe(first)
  })

  test('reuses the location of a fixed route mask across sources', () => {
    const { buildFromEachSource } = setup([
      { routeTree: null as any, from: '/photo', to: '/posts' },
    ])
    const [first, second] = buildFromEachSource({ to: '/photo' })
    expect(first!.maskedLocation!.href).toBe('/posts')
    expect(second).toBe(first)
  })

  test.each([
    ['a relative target', { to: '.' }, ['/photos/1', '/photos/2']],
    [
      'inherited params',
      { to: '/photos/$photoId' },
      ['/photos/1', '/photos/2'],
    ],
    [
      'the current search',
      { to: '/posts', search: true },
      ['/posts?page=1', '/posts?page=2'],
    ],
    [
      'a search updater',
      { to: '/posts', search: (prev: any) => ({ p: prev.page }) },
      ['/posts?p=1', '/posts?p=2'],
    ],
    [
      'the current hash',
      { to: '/posts', hash: true },
      ['/posts#one', '/posts#two'],
    ],
  ] as const)(
    'rebuilds a mask that reads %s for each source',
    (_, mask, expected) => {
      const { buildFromEachSource } = setup()
      const locations = buildFromEachSource({ to: '/photo', mask })
      expect(locations[1]).not.toBe(locations[0])
      expect(
        locations.map((location) => location.maskedLocation!.href),
      ).toEqual(expected)
    },
  )

  test('rebuilds a mask that reads the current state for each source', () => {
    const { buildFromEachSource } = setup()
    const locations = buildFromEachSource({
      to: '/photo',
      mask: { to: '/posts', state: true },
    })
    expect(locations[1]).not.toBe(locations[0])
    expect(
      locations.map((location) => (location.maskedLocation!.state as any).n),
    ).toEqual([1, 2])
  })

  test('rebuilds a route mask that reads the current location for each source', () => {
    const { buildFromEachSource } = setup([
      {
        routeTree: null as any,
        from: '/photo',
        to: '/posts',
        search: true,
        hash: true,
      },
    ])
    const locations = buildFromEachSource({ to: '/photo' })
    expect(locations[1]).not.toBe(locations[0])
    expect(locations.map((location) => location.maskedLocation!.href)).toEqual([
      '/posts?page=1#one',
      '/posts?page=2#two',
    ])
  })

  test('drops a cached route mask when the router is updated', () => {
    const { router, buildFromEachSource } = setup([
      { routeTree: null as any, from: '/photo', to: '/posts' },
    ])
    const opts = { to: '/photo' }
    const [first] = buildFromEachSource(opts)
    expect(first!.maskedLocation!.href).toBe('/posts')

    router.update({ ...router.options, routeMasks: undefined })
    const [afterUpdate] = buildFromEachSource(opts)
    expect(afterUpdate).not.toBe(first)
    expect(afterUpdate!.maskedLocation).toBeUndefined()
  })

  test('uses route masks that the router gets in an update', () => {
    const { router, buildFromEachSource } = setup()
    router.update({
      ...router.options,
      routeMasks: [{ routeTree: null as any, from: '/photo', to: '/posts' }],
    })
    const [location] = buildFromEachSource({ to: '/photo' })
    expect(location!.maskedLocation!.href).toBe('/posts')
  })
})

describe('navigate - masked locations', () => {
  const setup = (rewrite?: LocationRewrite, entry = '/shown') => {
    const rootRoute = new BaseRootRoute({})
    const realRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/tenant/real',
    })
    const shownRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/tenant/shown',
    })
    return createTestRouter({
      routeTree: rootRoute.addChildren([realRoute, shownRoute]),
      history: createMemoryHistory({ initialEntries: [entry] }),
      rewrite,
    })
  }

  test('keeps the hash of the real location', async () => {
    const router = setup(undefined, '/tenant/shown')
    await router.load()

    await router.navigate({
      to: '/tenant/real',
      search: { page: 1 },
      hash: 'section',
      mask: { to: '/tenant/shown' },
    })

    expect(router.state.location).toMatchObject({
      pathname: '/tenant/real',
      hash: 'section',
      href: '/tenant/real?page=1#section',
      publicHref: '/tenant/real?page=1#section',
      maskedLocation: { publicHref: '/tenant/shown' },
    })
  })

  test('has the keys of its history entry', async () => {
    const router = setup(undefined, '/tenant/shown')
    await router.load()

    await router.navigate({
      to: '/tenant/real',
      // The state of the page before it contains the keys of another entry.
      state: true,
      mask: { to: '/tenant/shown' },
    })

    const { key, __TSR_key } = router.history.location.state
    expect(__TSR_key).toBeDefined()
    expect(router.state.location.pathname).toBe('/tenant/real')
    expect(router.state.location.state).toMatchObject({ key, __TSR_key })
  })

  test('a location that is handed to navigate does not bring its mask', async () => {
    const router = setup(undefined, '/tenant/shown')
    await router.load()
    await router.navigate({
      to: '/tenant/real',
      mask: { to: '/tenant/shown' },
    })
    expect(router.history.location.href).toBe('/tenant/shown')

    await router.navigate({
      ...router.state.location,
      href: '/tenant/real?page=2',
    } as any)
    expect(router.history.location.href).toBe('/tenant/real?page=2')
    expect(router.state.location).toMatchObject({
      pathname: '/tenant/real',
      search: { page: 2 },
    })
    expect(router.state.location.maskedLocation).toBeUndefined()
  })

  test('a mask that ends with a reload shows the real page until then', async () => {
    const router = setup(undefined, '/tenant/shown')
    await router.load()
    for (const page of [1, 2]) {
      await router.navigate({
        to: '/tenant/real',
        search: { page },
        mask: { to: '/tenant/shown', unmaskOnReload: true },
      })
    }

    router.history.back()
    await router.load()
    expect(router.history.location.href).toBe('/tenant/shown')
    expect(router.state.location).toMatchObject({
      pathname: '/tenant/real',
      search: { page: 1 },
    })
  })

  test('a mask that ended with a reload does not come back when its state is kept', async () => {
    const router = setup(undefined, '/tenant/shown')
    await router.load()
    await router.navigate({
      to: '/tenant/real',
      state: { from: 'test' } as any,
      mask: { to: '/tenant/shown', unmaskOnReload: true },
    })
    // A reload creates a new router for the same history entry.
    const reloaded = createTestRouter({
      routeTree: router.routeTree,
      history: router.history,
    })
    await reloaded.load()
    expect(reloaded.state.location.pathname).toBe('/tenant/shown')

    await reloaded.navigate({
      to: '/tenant/real',
      state: true,
      mask: { to: '/tenant/shown' },
    })
    expect(reloaded.state.location.pathname).toBe('/tenant/real')

    await reloaded.navigate({ to: '/tenant/shown', state: true })
    expect(reloaded.state.location.pathname).toBe('/tenant/shown')
    expect(reloaded.state.location.maskedLocation).toBeUndefined()
  })

  // The history state only keeps the href of the real location.
  test.each([
    { name: 'plain', q: 'plain', hash: 'plain' },
    { name: 'ä ö', q: 'ä ö', hash: 'ä ö' },
    { name: '100%', q: '100%', hash: '100%' },
    { name: 'a/b?c#d', q: 'a/b?c#d', hash: 'a/b?c#d' },
    { name: '%2F%23', q: '%2F%23', hash: '%2F%23' },
    { name: '//evil.example', q: '//evil.example', hash: '//evil.example' },
  ])(
    'ends at the location of a navigation without a mask: $name',
    async ({ name, q, hash }) => {
      const locationAfter = async (mask?: { to: string }) => {
        const rootRoute = new BaseRootRoute({})
        const router = createTestRouter({
          routeTree: rootRoute.addChildren([
            new BaseRoute({
              getParentRoute: () => rootRoute,
              path: '/files/$name',
            }),
            new BaseRoute({ getParentRoute: () => rootRoute, path: '/shown' }),
          ]),
          history: createMemoryHistory({ initialEntries: ['/shown'] }),
        })
        await router.load()
        await router.navigate({
          to: '/files/$name',
          params: { name },
          search: { q, nested: { q } },
          hash,
          state: { from: 'test' } as any,
          mask,
        })
        const { maskedLocation, state, ...location } = router.state.location
        const { params } = router.state.matches.at(-1)!
        return {
          shown: maskedLocation?.publicHref,
          real: { ...location, params, from: (state as any).from },
        }
      }

      const masked = await locationAfter({ to: '/shown' })
      const unmasked = await locationAfter()

      expect(masked.shown).toBe('/shown')
      expect(unmasked.shown).toBeUndefined()
      expect(masked.real).toEqual(unmasked.real)
      expect(masked.real).toMatchObject({
        params: { name },
        search: { q, nested: { q } },
        from: 'test',
      })
    },
  )

  // Rewrites may change the URL they are given or return another one.
  test.each(['the same URL', 'a new URL'])(
    'keeps the real location with a rewrite that returns %s',
    async (returns) => {
      const change = (url: URL, pathname: string) => {
        const result = returns === 'a new URL' ? new URL(url) : url
        result.pathname = pathname
        return result
      }
      const router = setup({
        input: ({ url }) => change(url, `/tenant${url.pathname}`),
        output: ({ url }) => change(url, url.pathname.replace(/^\/tenant/, '')),
      })
      await router.load()

      await router.navigate({
        to: '/tenant/real',
        hash: 'section',
        mask: { to: '/tenant/shown' },
      })

      expect(router.state.location).toMatchObject({
        pathname: '/tenant/real',
        hash: 'section',
        publicHref: '/real#section',
        maskedLocation: { publicHref: '/shown' },
      })
      expect(router.state.matches.at(-1)?.fullPath).toBe('/tenant/real')
    },
  )
})

test('matchRoute does not build the mask of link options', async () => {
  const rootRoute = new BaseRootRoute({})
  const modalRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/photos/$photoId/modal',
  })
  const router = createTestRouter({
    routeTree: rootRoute.addChildren([modalRoute]),
    history: createMemoryHistory({ initialEntries: ['/photos/7/modal'] }),
  })
  await router.load()

  const maskParams = vi.fn(() => ({ photoId: '7' }))
  const linkOptions = {
    to: '/photos/$photoId/modal',
    params: { photoId: '7' },
    mask: { to: '/photos/$photoId', params: maskParams },
  }

  expect(router.matchRoute(linkOptions as any)).toEqual({ photoId: '7' })
  expect(maskParams).not.toHaveBeenCalled()
})

test('a masked entry stores a complete location, so an earlier version can open it', async () => {
  const root = new BaseRootRoute({})
  const real = new BaseRoute({ getParentRoute: () => root, path: '/real' })
  const shown = new BaseRoute({ getParentRoute: () => root, path: '/shown' })
  const history = createMemoryHistory({ initialEntries: ['/shown'] })
  const router = createTestRouter({
    routeTree: root.addChildren([real, shown]),
    history,
  })
  await router.load()

  await router.navigate({
    to: '/real',
    search: { page: 2 },
    hash: 'section',
    state: { from: 'list' },
    mask: { to: '/shown' },
  } as any)

  expect(history.location.state.__tempLocation).toMatchObject({
    pathname: '/real',
    search: '?page=2',
    hash: '#section',
    state: { from: 'list' },
  })
})

test('opens the page of a masked entry that an earlier version wrote', async () => {
  const root = new BaseRootRoute({})
  const real = new BaseRoute({ getParentRoute: () => root, path: '/real' })
  const shown = new BaseRoute({ getParentRoute: () => root, path: '/shown' })
  const history = createMemoryHistory({ initialEntries: ['/shown'] })
  const router = createTestRouter({
    routeTree: root.addChildren([real, shown]),
    history,
  })
  await router.load()
  history.push('/shown', {
    __tempLocation: {
      pathname: '/real',
      search: '?page=2',
      hash: '#section',
      href: '/real?page=2#section',
      state: { from: 'list' },
    },
  } as any)
  await router.load()
  expect(router.state.location).toMatchObject({
    pathname: '/real',
    search: { page: 2 },
    hash: 'section',
    state: { from: 'list' },
    maskedLocation: { pathname: '/shown' },
  })
  expect(router.state.matches.at(-1)?.routeId).toBe(real.id)
})

test('committing the current location again keeps the page and its mask', async () => {
  const root = new BaseRootRoute({})
  const real = new BaseRoute({ getParentRoute: () => root, path: '/real' })
  const shown = new BaseRoute({ getParentRoute: () => root, path: '/shown' })
  const router = createTestRouter({
    routeTree: root.addChildren([real, shown]),
    history: createMemoryHistory({ initialEntries: ['/tenant/shown'] }),
    rewrite: {
      input: ({ url }) => {
        url.pathname = url.pathname.replace(/^\/tenant/, '')
        return url
      },
      output: ({ url }) => {
        url.pathname = `/tenant${url.pathname}`
        return url
      },
    },
  })
  await router.load()
  await router.navigate({
    to: '/real',
    search: { page: 2 },
    mask: { to: '/shown' },
  } as any)
  await router.commitLocation({
    ...router.state.location,
    state: { saved: true },
    replace: true,
  } as any)
  expect(router.history.location.href).toBe('/tenant/shown')
  expect(router.state.location).toMatchObject({
    pathname: '/real',
    search: { page: 2 },
    state: { saved: true },
    maskedLocation: { pathname: '/shown' },
  })
})
