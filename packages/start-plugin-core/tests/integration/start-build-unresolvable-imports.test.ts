/**
 * Server-only imports the client cannot resolve (`cloudflare:workers`, Node
 * builtins) that only removed server code uses: the client build does not try
 * to resolve them and reports nothing (SPEC J4.12, G16), and the server runs
 * them.
 */
import { describe, expect, test } from 'vitest'
import { expectNoDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import {
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import { workerResolveHook } from './worker-resolve-hook'
import type { StartBundler } from '../build-harness'

const platform = `import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { env } from 'cloudflare:workers'
import { existsSync } from 'node:fs'
export const withEnv = createMiddleware({ type: 'function' }).server(
  ({ next }) => next({ context: { secret: env.SECRET } }),
)
export const readConfig = createServerFn()
  .middleware([withEnv])
  .handler(async ({ context }) => [
    context.secret,
    existsSync(process.cwd()) ? 'MARK_FS_OK' : 'MARK_FS_MISSING',
  ])
export const label = () => 'MARK_CLIENT_LABEL'
`

const encoding = `import { createIsomorphicFn, createServerOnlyFn } from '@tanstack/react-start'
import { Buffer } from 'node:buffer'
const toBase64 = (value: string) => Buffer.from(value).toString('base64')
export const encode = createServerOnlyFn(() => toBase64('server-only'))
export const encodeEither = createIsomorphicFn()
  .server(() => toBase64('isomorphic'))
  .client(() => 'MARK_CLIENT_ENCODE')
`

const files = {
  'src/platform.ts': platform,
  'src/encoding.ts': encoding,
  'src/client-entry.ts': `export { readConfig, label } from './platform'
export { encode, encodeEither } from './encoding'
`,
  // Dynamic import lets the hook register before the app module links.
  'src/ssr-entry.ts': `${workerResolveHook}
export const platform = () => import('./platform')
export const encoding = () => import('./encoding')
${callByIdExports}`,
}

const externalPlatform: Record<
  StartBundler,
  Pick<Parameters<typeof buildStart>[0], 'viteConfig' | 'rsbuildConfig'>
> = {
  vite: {
    viteConfig: {
      environments: { ssr: { resolve: { external: ['cloudflare:workers'] } } },
    },
  },
  rsbuild: {
    rsbuildConfig: {
      environments: { ssr: { output: { externals: ['cloudflare:workers'] } } },
    },
  },
}

describe.each(startBundlers)('%s build', (bundler) => {
  test.each([
    { name: 'sideEffects unset', sideEffects: undefined },
    { name: 'sideEffects false', sideEffects: false },
  ])(
    'the client build succeeds without the platform and builtin modules; the server build keeps them and the server fn runs ($name)',
    async ({ sideEffects }) => {
      const { client, ssr, root } = await buildStart({
        bundler,
        files,
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
        sideEffects,
        ...externalPlatform[bundler],
      })
      expect({
        platform: client.where('cloudflare:workers'),
        builtin: client.where('node:fs'),
        buffer: client.where('node:buffer'),
        secret: client.where('MARK_ENV_SECRET'),
        label: client.where('MARK_CLIENT_LABEL'),
      }).toEqual({
        platform: 'nowhere',
        builtin: 'nowhere',
        buffer: 'nowhere',
        secret: 'nowhere',
        label: 'eager',
      })
      for (const file of ['src/platform.ts', 'src/encoding.ts']) {
        expectNoDiagnostic(client.warnings, { file, root })
      }
      const clientRun = (
        await client.run(`${requestsOfPrelude}let refused = false
try {
  entry.encode()
} catch {
  refused = true
}
return {
  label: entry.label(),
  encoded: [refused, entry.encodeEither()],
  url: entry.readConfig.url,
  requests: await requestsOf(entry.readConfig),
}`)
      ).result as {
        label: string
        encoded: Array<unknown>
        url: string
        requests: Array<unknown>
      }
      expect(clientRun.label).toBe('MARK_CLIENT_LABEL')
      expect(clientRun.encoded).toEqual([true, 'MARK_CLIENT_ENCODE'])
      expect(clientRun.requests).toEqual([
        { url: clientRun.url, method: 'GET' },
      ])
      const url = (await client.run(`return entry.readConfig.url`)).result
      const { result } =
        await ssr.run(`${callByIdPrelude}const { readConfig } = await entry.platform()
const { encode, encodeEither } = await entry.encoding()
return {
  ssr: await readConfig(),
  encoded: [encode(), encodeEither()],
  byId: await callById(serverFnId(${JSON.stringify(url)})),
  externalRequests: [...entry.workerRequests],
}`)
      const expected = ['MARK_ENV_SECRET', 'MARK_FS_OK']
      expect(result).toEqual({
        ssr: expected,
        encoded: [
          Buffer.from('server-only').toString('base64'),
          Buffer.from('isomorphic').toString('base64'),
        ],
        byId: expected,
        externalRequests: expect.arrayContaining(['cloudflare:workers']),
      })
    },
  )
})
