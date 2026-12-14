import { expectTypeOf, test } from 'vitest'
import { BaseRootRoute, BaseRoute } from '../src'
import { createRequestHandler } from '../src/ssr/server'
import { createTestRouter } from './routerTestUtils'
import type { SsrStreamingOption } from '../src/ssr/server'

function checkStreamingInference() {
  const root = new BaseRootRoute({ beforeLoad: () => ({ site: 'example' }) })
  const article = new BaseRoute({
    getParentRoute: () => root,
    path: 'articles/$id',
    validateSearch: () => ({ page: 1 }),
    context: () => ({ user: 'anonymous' }),
    beforeLoad: () => ({ preview: false, user: { name: 'Alice' } }),
    loader: () => ({ title: 'Article' }),
  })
  const routeTree = root.addChildren([article])
  const createRouter = () => createTestRouter({ routeTree, isServer: true })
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
          }
          if (match.routeId === '/articles/$id') {
            expectTypeOf(match.params.id).toEqualTypeOf<string>()
            expectTypeOf(match.search.page).toEqualTypeOf<number>()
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
            // @ts-expect-error The policy cannot rewrite route parameters.
            match.params.id = 'another'
            // @ts-expect-error The request policy cannot change the match.
            match.status = 'pending'
            return { render: !match.context.preview }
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
