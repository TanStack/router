import { expectTypeOf, test } from 'vitest'
import { BaseRootRoute, BaseRoute, RouterCore } from '@tanstack/router-core'
import { createRequestHandler } from '@tanstack/router-core/ssr/server'
import type { GetStoreConfig } from '@tanstack/router-core'
import type { SsrStreamingOption } from '@tanstack/router-core/ssr/server'

declare const getStoreConfig: GetStoreConfig

function checkStreamingInference() {
  const root = new BaseRootRoute({
    validateSearch: () => ({ tab: 1 }),
    beforeLoad: () => ({ site: 'example' }),
  })
  const article = new BaseRoute({
    getParentRoute: () => root,
    path: 'articles/$id',
    params: {
      parse: ({ id }) => ({ id: Number(id), section: id }),
      stringify: ({ id }) => ({ id: String(id) }),
    },
    validateSearch: () => ({ page: 1 }),
    loaderDeps: ({ search }) => ({ page: search.page }),
    context: () => ({ user: 'anonymous' }),
    beforeLoad: () => ({ preview: false, user: { name: 'Alice' } }),
    loader: () => ({ title: 'Article' }),
  })
  const revision = new BaseRoute({
    getParentRoute: () => article,
    path: 'revisions/$revision',
    params: {
      parse: ({ revision }) => ({ revision, section: Number(revision) }),
      stringify: ({ revision }) => ({ revision }),
    },
  })
  const routeTree = root.addChildren([article.addChildren([revision])])
  const createRouter = () =>
    new RouterCore({ routeTree, isServer: true }, getStoreConfig)
  const request = new Request('http://localhost/articles/42')
  return createRequestHandler({
    createRouter,
    request,
    ssr: {
      streaming: async ({ request, matches }) => {
        expectTypeOf(request).toEqualTypeOf<Request>()
        // @ts-expect-error The route order is read-only.
        matches.pop()
        for (const match of matches) {
          if (
            match.routeId === '__root__' &&
            match.status === 'success' &&
            match._notFound
          ) {
            expectTypeOf(match.context.site).toEqualTypeOf<string | undefined>()
            // @ts-expect-error A root validation failure can render a not-found page.
            match.search.tab.toFixed()
          }
          if (match.routeId === '/articles/$id') {
            // @ts-expect-error The failing route may retain the raw path parameter.
            match.params.id.toFixed()
            // @ts-expect-error Search validation may not have supplied a page.
            match.search.page.toFixed()
            // @ts-expect-error loaderDeps can throw before producing a value.
            match.loaderDeps.page.toFixed()
            expectTypeOf(match.loaderData?.title).toEqualTypeOf<
              string | undefined
            >()
            expectTypeOf(match.context.preview).toEqualTypeOf<
              boolean | undefined
            >()
            expectTypeOf(match.context.user).toEqualTypeOf<
              string | { name: string } | undefined
            >()
            if (
              match.status !== 'success' ||
              match.ssr === false ||
              match._notFound
            ) {
              // @ts-expect-error Validation can fail or SSR can skip beforeLoad.
              const preview: boolean = match.context.preview
              return undefined
            }
            expectTypeOf(match.context.preview).toEqualTypeOf<boolean>()
            expectTypeOf(match.context.user.name).toEqualTypeOf<string>()
            expectTypeOf(match.params.id).toEqualTypeOf<number>()
            expectTypeOf(match.params.section).toEqualTypeOf<string | number>()
            if ('revision' in match.params) {
              // @ts-expect-error Raw child keys do not prove that parsing succeeded.
              match.params.section.toFixed()
            }
            expectTypeOf(match.search.page).toEqualTypeOf<number>()
            expectTypeOf(match.search.tab).toEqualTypeOf<number>()
            expectTypeOf(match.loaderDeps.page).toEqualTypeOf<number>()
            // @ts-expect-error The policy cannot rewrite route parameters.
            match.params.id = 3
            // @ts-expect-error The request policy cannot change the match.
            match.status = 'pending'
            return { render: !match.context.preview }
          }
          if (
            match.routeId === '/articles/$id/revisions/$revision' &&
            match.status === 'success' &&
            match.ssr !== false &&
            !match._notFound
          ) {
            expectTypeOf(match.params.section).toEqualTypeOf<number>()
            expectTypeOf(match.params.id).toEqualTypeOf<number>()
            expectTypeOf(match.search.page).toEqualTypeOf<number>()
          }
        }
        return undefined
      },
    },
  })(({ router }) => {
    expectTypeOf(
      router.serverSsr!.shouldStream('render'),
    ).toEqualTypeOf<boolean>()
    // @ts-expect-error Only the render channel is supported.
    router.serverSsr!.shouldStream('head')
    return new Response()
  })
}

test('the standalone policy narrows loaded matches by route id', () => {
  expectTypeOf(checkStreamingInference).returns.toEqualTypeOf<
    Promise<Response>
  >()
})

test('streaming config and callback results require a render boolean', () => {
  const staticPolicy: SsrStreamingOption = { render: true }
  const dynamicPolicy: SsrStreamingOption = () => undefined
  // @ts-expect-error A callback belongs on streaming, not render.
  const nested: SsrStreamingOption = { render: () => true }
  // @ts-expect-error No head streaming.
  const extra: SsrStreamingOption = { render: true, head: true }
  // @ts-expect-error Return the grouped configuration.
  const invalid: SsrStreamingOption = () => false
  // @ts-expect-error An explicit value requires the grouped configuration too.
  const bare: SsrStreamingOption = true
  void [staticPolicy, dynamicPolicy, nested, extra, invalid, bare]
})
