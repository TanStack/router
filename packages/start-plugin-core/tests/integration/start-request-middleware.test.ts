/**
 * Request middleware only runs on the server: client builds leave
 * `requestMiddleware` out of `createStart()`'s options, with the code and
 * the server-only imports only it references.
 */
import { describe, expect, test } from 'vitest'
import { appFiles, buildStartApp, createStartApp } from './start-app'

const timeout = 60_000

describe.each(['vite', 'rsbuild'] as const)('%s', (bundler) => {
  test(
    'a client build has no request middleware, and import protection allows the server-only modules only it imports',
    async () => {
      const app = await createStartApp(
        appFiles({
          'src/trace.server.ts': `export const traceRequestMiddleware = <T>(name: string, middleware: T) => {
  console.log('TRACE_WRAPPER', name)
  return middleware
}
`,
          'src/start.ts': `import { createMiddleware, createStart } from '@tanstack/react-start'
import { traceRequestMiddleware } from './trace.server'
const auth = createMiddleware().server(({ next }) => {
  console.log('AUTH_MIDDLEWARE')
  return next()
})
const log = createMiddleware({ type: 'function' }).client(({ next }) => {
  console.log('FUNCTION_MIDDLEWARE')
  return next()
})
export const startInstance = createStart(() => ({
  requestMiddleware: [traceRequestMiddleware('REQUEST_AUTH', auth)],
  functionMiddleware: [log],
}))
`,
        }),
      )
      const { client, server } = await buildStartApp(app, bundler)

      expect(client).toContain('FUNCTION_MIDDLEWARE')
      expect(client).not.toContain('TRACE_WRAPPER')
      expect(client).not.toContain('REQUEST_AUTH')
      expect(server).toContain('TRACE_WRAPPER')
      expect(server).toContain('REQUEST_AUTH')
      expect(server).toContain('AUTH_MIDDLEWARE')
    },
    timeout,
  )
})
