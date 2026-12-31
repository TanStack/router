// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BaseRootRoute,
  BaseRoute,
  RouterCore,
  createNonReactiveMutableStore,
  createNonReactiveReadonlyStore,
} from '@tanstack/router-core'
import { HEADERS } from '../src/constants'

vi.mock('#tanstack-start-entry', () => ({ startInstance: undefined }))

vi.mock('#tanstack-router-entry', () => ({
  getRouter: () => {
    const rootRoute = new BaseRootRoute({})
    return new RouterCore(
      {
        routeTree: rootRoute.addChildren([
          new BaseRoute({ getParentRoute: () => rootRoute, path: '/' }),
        ]),
        isServer: true,
      },
      () => ({
        createMutableStore: createNonReactiveMutableStore,
        createReadonlyStore: createNonReactiveReadonlyStore,
        batch: (fn) => fn(),
      }),
    )
  },
}))

/** Requests `/` from a server that Start's plugin built with this value. */
async function isShell(
  env: 'true' | 'request' | 'false',
  headers?: Record<string, string>,
) {
  vi.stubEnv('TSS_SHELL', env)
  vi.resetModules()
  const { createStartHandler } = await import('../src/createStartHandler')
  const handler = createStartHandler(
    ({ router }) => new Response(String(router.isShell())),
  )
  const response = await handler(
    new Request('http://localhost/', {
      headers: { accept: 'text/html', ...headers },
    }),
  )
  return response.text()
}

afterEach(() => {
  vi.unstubAllEnvs()
})

// The prerenderer can only use the request to ask for the shell. Runtimes such
// as workerd do not have the environment variables of the build.
describe('the shell of SPA mode', () => {
  const asked = { [HEADERS.TSS_SHELL]: 'true' }

  it('is every document of the dev server', async () => {
    expect(await isShell('true')).toBe('true')
  })

  it('is what a build answers when the request asks for it', async () => {
    expect(await isShell('request', asked)).toBe('true')
    expect(await isShell('request')).toBe('false')
  })

  it('does not exist without SPA mode', async () => {
    expect(await isShell('false', asked)).toBe('false')
  })
})
