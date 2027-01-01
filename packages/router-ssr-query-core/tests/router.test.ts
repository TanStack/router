import { runInNewContext } from 'node:vm'
import { MutationCache, QueryCache, QueryClient } from '@tanstack/query-core'
import { redirect } from '@tanstack/router-core'
import { hydrate } from '@tanstack/router-core/ssr/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRouter, renderScripts } from './utils'

const browserClients = new Set<QueryClient>()

afterEach(() => {
  for (const client of browserClients) {
    client.clear()
  }
  browserClients.clear()
  delete window.$_TSR
  window.history.replaceState(null, '', '/')
})

function createBrowserRouter(queryClient: QueryClient) {
  browserClients.add(queryClient)
  return createRouter(queryClient, false)
}

function createScriptRunner() {
  const context: Record<string, any> = {
    document: { currentScript: { remove() {} } },
  }
  context.self = context
  return (source: string) => {
    runInNewContext(source, context)
    window.$_TSR = context.$_TSR
  }
}

it.each(['before', 'after'])(
  'hydrates queries of the render when they arrive %s hydration',
  async (arrival) => {
    const serverClient = new QueryClient()
    serverClient.setQueryData(['loader'], 'from loader')
    const scripts = await renderScripts(serverClient, () =>
      serverClient.fetchQuery({
        queryKey: ['render'],
        queryFn: () => 'from render',
      }),
    )
    const browserClient = new QueryClient()
    const router = createBrowserRouter(browserClient)
    const runScript = createScriptRunner()

    scripts.initial.forEach(runScript)
    if (arrival === 'before') {
      scripts.late.forEach(runScript)
    }
    await hydrate(router)

    expect(browserClient.getQueryData(['loader'])).toBe('from loader')
    if (arrival === 'after') {
      expect(browserClient.getQueryData(['render'])).toBeUndefined()
      scripts.late.forEach(runScript)
    }
    expect(browserClient.getQueryData(['render'])).toBe('from render')
  },
)

describe('redirects', () => {
  it.each(['query', 'mutation'])(
    'navigates when a %s throws a redirect and reports other errors',
    async (kind) => {
      const onError = vi.fn()
      const onSettled = vi.fn()
      const queryClient = new QueryClient({
        queryCache: new QueryCache({ onError, onSettled }),
        mutationCache: new MutationCache({ onError, onSettled }),
      })
      const router = createBrowserRouter(queryClient)
      const failWith = (error: unknown) => {
        const fail = () => Promise.reject(error)
        return kind === 'query'
          ? queryClient.fetchQuery({ queryKey: ['fails'], queryFn: fail })
          : queryClient
              .getMutationCache()
              .build(queryClient, { mutationFn: fail })
              .execute(undefined)
      }
      const error = new Error('failed')
      const loginRedirect = redirect({ to: '/login' })

      await expect(failWith(loginRedirect)).rejects.toBe(loginRedirect)
      await vi.waitFor(() => {
        expect(router.history.location.pathname).toBe('/login')
      })
      expect(onError).not.toHaveBeenCalled()

      await expect(failWith(error)).rejects.toBe(error)
      expect(onError).toHaveBeenCalledOnce()
      expect(onError.mock.calls[0]![0]).toBe(error)
      expect(onSettled).toHaveBeenCalledTimes(2)
    },
  )
})
