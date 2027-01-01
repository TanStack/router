import { describe, expect, test, vi } from 'vitest'
import { generateServerFnResolverModule } from '../src/start-compiler/server-fn-resolver-module'
import { generateViteRscForwarder } from '../src/vite/rsc-forwarder'

const serverFnsById = {
  fn_a: {
    functionName: 'fnA',
    functionId: 'fn_a',
    extractedFilename: '/app/fn-a.ts',
    filename: '/app/fn-a.ts',
    isClientReferenced: true,
  },
}

describe('generateServerFnResolverModule', () => {
  test.each([false, true])(
    'resolves public exports and checks client access with static imports: %s',
    async (useStaticImports) => {
      const entry = {
        ...serverFnsById.fn_a,
        extractedFilename: `data:text/javascript,${encodeURIComponent(
          'export const fnA = () => "resolved"',
        )}`,
      }
      const source = generateServerFnResolverModule({
        serverFnsById: {
          fn_a: entry,
          fn_private: { ...entry, isClientReferenced: false },
        },
        includeClientReferencedCheck: true,
        memoizeModules: true,
        useStaticImports,
      })
      const { getServerFnById } = await import(
        /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(source)}`
      )
      const action = await getServerFnById('fn_a', { origin: 'client' })
      expect(action()).toBe('resolved')
      await expect(async () =>
        getServerFnById('fn_private', { origin: 'client' }),
      ).rejects.toThrow('Server function not accessible from client')
      expect(await getServerFnById('fn_private', { origin: 'server' })).toBe(
        action,
      )
      await expect(async () =>
        getServerFnById('missing', { origin: 'server' }),
      ).rejects.toThrow('Server function info not found')
    },
  )

  const loadResolver = (source: string) =>
    import(
      /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(source)}`
    )
  const providerEntry = {
    ...serverFnsById.fn_a,
    extractedFilename: `data:text/javascript,${encodeURIComponent(
      'export const fnA = () => "loaded"',
    )}`,
  }

  test('returns the function without a promise once its module is loaded', async () => {
    const { getServerFnById } = await loadResolver(
      generateServerFnResolverModule({
        serverFnsById: {
          fn_a: providerEntry,
          fn_private: { ...providerEntry, isClientReferenced: false },
        },
        includeClientReferencedCheck: true,
        memoizeModules: true,
      }),
    )

    const [first, concurrent] = await Promise.all([
      getServerFnById('fn_a', { origin: 'client' }),
      getServerFnById('fn_a', { origin: 'server' }),
    ])
    expect(concurrent).toBe(first)
    expect(getServerFnById('fn_a', { origin: 'client' })).toBe(first)

    // A loaded module must not bypass the access check.
    await getServerFnById('fn_private', { origin: 'server' })
    expect(() => getServerFnById('fn_private', { origin: 'client' })).toThrow(
      'Server function not accessible from client',
    )
  })

  test('imports on every call by default', async () => {
    const { getServerFnById } = await loadResolver(
      generateServerFnResolverModule({
        serverFnsById: { fn_a: providerEntry },
        includeClientReferencedCheck: false,
      }),
    )

    await getServerFnById('fn_a', { origin: 'server' })
    expect(getServerFnById('fn_a', { origin: 'server' })).toBeInstanceOf(
      Promise,
    )
  })
})

describe('generateViteRscForwarder', () => {
  test.each([
    { memoizeModules: true, loads: 1 },
    { memoizeModules: false, loads: 3 },
  ])(
    'loads the RSC entry $loads time(s) for three calls with memoizeModules: $memoizeModules',
    async ({ memoizeModules, loads }) => {
      const action = () => 'loaded'
      const loadModule = vi.fn(async () => ({ getServerFnById: () => action }))
      const source = generateViteRscForwarder(
        {
          type: 'vite-rsc-forward',
          sourceEnvironmentName: 'rsc',
          sourceEntry: 'index',
          exportName: 'getServerFnById',
        },
        { memoizeModules },
      )
      const getServerFnById = new Function(
        'viteRsc',
        `${source
          .replaceAll('import.meta.viteRsc', 'viteRsc')
          .replace('export ', '')}
        return getServerFnById`,
      )({ loadModule })

      for (let call = 0; call < 3; call++) {
        expect(await getServerFnById('fn_a', { origin: 'server' })).toBe(action)
      }
      expect(loadModule).toHaveBeenCalledTimes(loads)
      expect(loadModule).toHaveBeenCalledWith('rsc', 'index')
    },
  )
})
