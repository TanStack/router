import { expect, test } from 'vitest'
import { runWithStartContext } from '@tanstack/start-storage-context'
import { createMiddleware } from '../src/createMiddleware'
import { executeMiddleware } from '../src/createServerFn'

function runOnServer(
  middlewares: Parameters<typeof executeMiddleware>[0],
  data: unknown,
) {
  return runWithStartContext(
    {
      getRouter() {
        throw new Error('Function middleware does not need a router')
      },
      request: new Request('http://localhost/_serverFn/middleware-test'),
      startOptions: {},
      contextAfterGlobalMiddlewares: {},
      executedRequestMiddlewares: new Set(),
      handlerType: 'serverFn',
    },
    () =>
      executeMiddleware(middlewares, 'server', {
        method: 'POST',
        data,
        serverFnMeta: { id: 'middleware-test' },
        context: {},
      }),
  )
}

test('a middleware branched from a base does not inherit a sibling validator or server handler', async () => {
  const base = createMiddleware({ type: 'function' })

  base
    .validator((input: unknown) => {
      if (typeof input !== 'string') {
        throw new Error('Expected string')
      }
      return input
    })
    .server(async ({ next }) => next({ context: { branch: 'validated' } }))

  const plain = base.server(async ({ next }) =>
    next({ context: { branch: 'plain' } }),
  )

  expect(base.options.validator).toBeUndefined()
  expect(base.options.server).toBeUndefined()
  expect(plain.options.validator).toBeUndefined()

  const result = await runOnServer([plain], 123)
  expect(result.context).toEqual({ branch: 'plain' })
})

test('request middlewares branched from a shared middleware list do not share handlers', () => {
  const dep = createMiddleware()
  const base = createMiddleware().middleware([dep])

  const first = base.server(async ({ next }) => next())
  const second = base.middleware([dep])

  expect(base.options.server).toBeUndefined()
  expect(second.options.server).toBeUndefined()
  expect(first.options.server).toBeDefined()
})
