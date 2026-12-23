import { BaseRootRoute, BaseRoute } from '@tanstack/router-core'
import { expectTypeOf, test } from 'vitest'
import { createStartHandler } from '@tanstack/start-server-core'
import type { RouterCore } from '@tanstack/router-core'
import type { CreateStartHandlerOptions } from '@tanstack/start-server-core'
import type {
  RequestHandler,
  RequestOptions,
} from '@tanstack/start-server-core'

function checkStreamingPolicy(request: Request) {
  const root = new BaseRootRoute({})
  const post = new BaseRoute({
    getParentRoute: () => root,
    path: 'posts/$postId',
    loader: () => ({ published: true }),
  })
  const tree = root.addChildren([post])
  type AppRegister = {
    router: RouterCore<typeof tree, 'never', false>
    server: { requestContext: { tenantId: string } }
  }

  const handler = () => new Response()
  const options: CreateStartHandlerOptions<AppRegister> = {
    handler,
    ssr: {
      streaming: async (ctx) => {
        expectTypeOf<keyof typeof ctx>().toEqualTypeOf<'request' | 'matches'>()
        expectTypeOf(ctx.request).toEqualTypeOf<Request>()
        for (const match of ctx.matches) {
          if (
            match.routeId === '/posts/$postId' &&
            match.status === 'success' &&
            match.ssr !== false &&
            !match._notFound
          ) {
            expectTypeOf(match.params.postId).toEqualTypeOf<string>()
            expectTypeOf(match.loaderData?.published).toEqualTypeOf<
              boolean | undefined
            >()
          }
          // @ts-expect-error The policy observes matches without changing them.
          match.status = 'success'
        }
        // @ts-expect-error The rendered branch is read-only.
        ctx.matches.pop()
        return { render: true }
      },
    },
  }
  const handle = createStartHandler<AppRegister>(options)
  expectTypeOf(handle).toEqualTypeOf<RequestHandler<AppRegister>>()
  const override: RequestOptions<AppRegister> = {
    context: { tenantId: 'example' },
    ssr: { streaming: { render: false } },
  }
  handle(request, override)
  handle(request, { context: { tenantId: 'example' } })
  // @ts-expect-error Registered context still requires request options.
  handle(request)
  // @ts-expect-error A streaming override does not replace the required context.
  handle(request, { ssr: { streaming: { render: true } } })
  // @ts-expect-error The registered tenant identifier is required.
  handle(request, { context: {}, ssr: {} })

  const optional = createStartHandler({
    handler,
    ssr: { streaming: { render: false } },
  })
  const requestOptions: RequestOptions<unknown> = {
    ssr: { streaming: { render: true } },
  }
  optional(request)
  optional(request, requestOptions)
  optional(request, { ssr: {} })
  // @ts-expect-error Only the handler can provide a callback.
  optional(request, { ssr: { streaming: () => ({ render: true }) } })
  // @ts-expect-error Only render can be overridden.
  optional(request, { ssr: { streaming: { render: false, head: true } } })
  // @ts-expect-error A policy returns an object or undefined.
  createStartHandler({ handler, ssr: { streaming: () => true } })
  // @ts-expect-error A static policy requires a render field.
  createStartHandler({ handler, ssr: { streaming: true } })
}

test('streaming policies retain registered matches and request context', () => {
  expectTypeOf(checkStreamingPolicy).toBeFunction()
})
