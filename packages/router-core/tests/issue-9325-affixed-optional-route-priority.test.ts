import { describe, expect, test } from 'vitest'
import { createMemoryHistory } from '@tanstack/history'
import { BaseRootRoute, BaseRoute } from '../src'
import { createTestRouter } from './routerTestUtils'

function createSitemapRouter(
  initialPath: string,
  order: 'category-first' | 'sitemap-first',
) {
  const rootRoute = new BaseRootRoute({})
  const categoryIndexRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/$categorySlug/',
  })
  const sitemapRoute = new BaseRoute({
    getParentRoute: () => rootRoute,
    path: '/post-sitemap{-$page}.xml',
  })

  const children =
    order === 'category-first'
      ? [categoryIndexRoute, sitemapRoute]
      : [sitemapRoute, categoryIndexRoute]

  const router = createTestRouter({
    routeTree: rootRoute.addChildren(children),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })

  return { router, categoryIndexRoute, sitemapRoute }
}

describe('issue #9325: affixed optional route takes priority over bare dynamic index route', () => {
  test.each(['category-first', 'sitemap-first'] as const)(
    'matches /post-sitemap{-$page}.xml before /$categorySlug/ (%s)',
    async (order) => {
      const { router, categoryIndexRoute, sitemapRoute } = createSitemapRouter(
        '/post-sitemap1.xml',
        order,
      )

      try {
        await router.load()
        expect(router.state.matches.at(-1)).toMatchObject({
          routeId: sitemapRoute.id,
          params: { page: '1' },
        })

        expect(
          router.matchRoutes('/post-sitemap.xml', {}).at(-1),
        ).toMatchObject({
          routeId: sitemapRoute.id,
          params: {},
        })

        expect(router.matchRoutes('/electronics', {}).at(-1)).toMatchObject({
          routeId: categoryIndexRoute.id,
          params: { categorySlug: 'electronics' },
        })
      } finally {
        router.history.destroy()
      }
    },
  )

  test('matches affixed dynamic route before bare dynamic index route', () => {
    const rootRoute = new BaseRootRoute({})
    const categoryIndexRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/$categorySlug/',
    })
    const postXmlRoute = new BaseRoute({
      getParentRoute: () => rootRoute,
      path: '/post-{$id}.xml',
    })
    const router = createTestRouter({
      routeTree: rootRoute.addChildren([categoryIndexRoute, postXmlRoute]),
      history: createMemoryHistory({ initialEntries: ['/post-42.xml'] }),
    })

    try {
      expect(router.matchRoutes('/post-42.xml', {}).at(-1)).toMatchObject({
        routeId: postXmlRoute.id,
        params: { id: '42' },
      })
      expect(router.matchRoutes('/electronics', {}).at(-1)).toMatchObject({
        routeId: categoryIndexRoute.id,
        params: { categorySlug: 'electronics' },
      })
    } finally {
      router.history.destroy()
    }
  })
})
