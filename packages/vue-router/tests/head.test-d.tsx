import { expectTypeOf, test } from 'vitest'
import { createRootRoute, createRoute } from '../src'
import type { AnyRouteMatch } from '@tanstack/router-core'
import type * as Vue from 'vue'

type DataAttributes = {
  [K in `data-${string}`]?: unknown
}
type VueHeadMeta = Vue.MetaHTMLAttributes &
  DataAttributes & {
    'script:ld+json'?: Record<string, unknown>
  }
type VueHeadScript = Vue.ScriptHTMLAttributes &
  DataAttributes & { children?: string }
type VueHeadLink = Vue.LinkHTMLAttributes & DataAttributes

test('head meta, links and scripts use Vue HTML attribute types', () => {
  expectTypeOf<AnyRouteMatch['meta']>().toEqualTypeOf<
    Array<VueHeadMeta | undefined> | undefined
  >()
  expectTypeOf<AnyRouteMatch['links']>().toEqualTypeOf<
    Array<VueHeadLink | undefined> | undefined
  >()
  expectTypeOf<AnyRouteMatch['scripts']>().toEqualTypeOf<
    Array<VueHeadScript | undefined> | undefined
  >()
  expectTypeOf<AnyRouteMatch['headScripts']>().toEqualTypeOf<
    Array<VueHeadScript | undefined> | undefined
  >()

  const rootRoute = createRootRoute()

  createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    head: () => ({
      meta: [
        { title: 'Hello' },
        { name: 'description', content: 'hello', charset: 'utf-8' },
        { 'script:ld+json': { '@context': 'https://schema.org' } },
      ],
      links: [{ rel: 'stylesheet', href: '/app.css' }],
      scripts: [
        { src: '/app.js', defer: true },
        { children: 'window.foo = true' },
      ],
    }),
  })

  const _dataMeta: NonNullable<AnyRouteMatch['meta']> = [
    { name: 'description', content: 'hello', 'data-testid': 'meta' },
  ]
  const _dataLinks: NonNullable<AnyRouteMatch['links']> = [
    { rel: 'stylesheet', href: '/app.css', 'data-testid': 'link' },
  ]
  const _dataScripts: NonNullable<AnyRouteMatch['scripts']> = [
    { src: '/app.js', 'data-testid': 'script' },
  ]

  const _invalidMeta: NonNullable<AnyRouteMatch['meta']> = [
    // @ts-expect-error unknown meta attributes are rejected
    { name: 'description', notARealAttr: true },
  ]
  const _invalidLinks: NonNullable<AnyRouteMatch['links']> = [
    // @ts-expect-error unknown link attributes are rejected
    { rel: 'stylesheet', notARealAttr: true },
  ]
  const _invalidScripts: NonNullable<AnyRouteMatch['scripts']> = [
    // @ts-expect-error unknown script attributes are rejected
    { src: '/app.js', notARealAttr: true },
  ]
})
