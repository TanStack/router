/**
 * Only surviving edges are reported (SPEC J6.4): a denied import used only inside
 * code the Start compiler removes from an environment is not reported by a Vite
 * or Rsbuild dev server, however the boundary is written; a kept use is.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../../file-end'
import {
  inDevRequest,
  startDevServerShared,
  startRequestFiles,
} from '../../dev-server'
import { startRsbuildDevServer } from '../../rsbuild-dev-server'
import {
  distinct,
  reportedImporters,
  violationRecorder,
} from '../../importProtection/start-apps'
import { slug } from './hosts'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

/** A package `name` whose `denied` gives `REAL_<name>`. */
const sdk = (name: string) => ({
  [`node_modules/${name}/package.json`]: JSON.stringify({
    name,
    type: 'module',
    exports: './index.js',
  }),
  [`node_modules/${name}/index.js`]: `export const denied = () => 'REAL_${name}'\n`,
})

const header = (
  sdkName: string,
) => `import { createServerFn, createServerOnlyFn, createClientOnlyFn, createIsomorphicFn, createMiddleware } from '@tanstack/react-start'
import { denied } from '${sdkName}'
`

/** Uses of `server-sdk` (denied to the client) inside a boundary the client drops. */
const clientBoundaries: Record<string, string> = {
  'createServerFn().handler': `export const fn = createServerFn().handler(async () => denied())`,
  'a parenthesized createServerFn().handler argument': `export const fn = createServerFn().handler((() => denied()))`,
  'a wrapped createServerFn().handler argument': `const withAuth = <T,>(fn: T) => fn
export const fn = createServerFn().handler(withAuth(async () => denied()))`,
  'a createServerFn().handler argument with a type assertion': `export const fn = createServerFn().handler((async () => denied()) as any)`,
  'createServerFn().handler through a namespace import': `import * as Start from '@tanstack/react-start'
export const fn = Start.createServerFn().handler(() => denied())`,
  'createServerOnlyFn through a namespace import': `import * as Start from '@tanstack/react-start'
export const fn = Start.createServerOnlyFn(() => denied())`,
  'a handler after a validator': `export const fn = createServerFn({ method: 'GET' }).validator((d: unknown) => d).handler(() => denied())`,
  createServerOnlyFn: `export const fn = createServerOnlyFn(() => denied())`,
  'createMiddleware().server': `export const middleware = createMiddleware({ type: 'function' }).server(({ next }) => {
  const secret = denied()
  return next({ context: { secret } })
})`,
  'createIsomorphicFn().server': `export const fn = createIsomorphicFn().server(() => denied())`,
}

/** Uses of `browser-sdk` (denied to the server) inside a boundary the server drops. */
const serverBoundaries: Record<string, string> = {
  createClientOnlyFn: `export const fn = createClientOnlyFn(() => denied())`,
  'a createClientOnlyFn argument with a satisfies clause': `export const fn = createClientOnlyFn((() => denied()) satisfies () => unknown)`,
  'a parenthesized createIsomorphicFn().client argument': `export const fn = createIsomorphicFn().client((() => denied()))`,
}

/** A use after a handler, which the client keeps. */
const leaky = `export const fn = createServerFn().handler(async () => {
  return denied()
})
export function leakyReference() {
  return denied()
}`

/** A use outside a client-only boundary, which the server keeps. */
const serverLeaky = `export const fn = createClientOnlyFn(() => denied())
export const leak = () => denied()`

const files: Record<string, string> = {
  ...sdk('server-sdk'),
  ...sdk('browser-sdk'),
  ...Object.fromEntries([
    ...Object.entries(clientBoundaries).map(([name, body]) => [
      `src/cases/client-${slug(name)}.ts`,
      header('server-sdk') + body + '\n',
    ]),
    ...Object.entries(serverBoundaries).map(([name, body]) => [
      `src/cases/server-${slug(name)}.ts`,
      header('browser-sdk') + body + '\n',
    ]),
    ['src/cases/leaky.ts', header('server-sdk') + leaky + '\n'],
    ['src/cases/server-leaky.ts', header('browser-sdk') + serverLeaky + '\n'],
  ]),
}
files['src/entry.ts'] = Object.keys(files)
  .filter((file) => file.startsWith('src/cases/'))
  .map(
    (file, index) =>
      `export * as c${index} from './${file.slice('src/'.length, -'.ts'.length)}'`,
  )
  .join('\n')

const importProtection = {
  client: { specifiers: ['server-sdk'] },
  server: { specifiers: ['browser-sdk'] },
  mockAccess: 'off' as const,
}

describe('vite dev', () => {
  const recorded = violationRecorder(importProtection)
  let server: DevServer
  const opening = closeAfterAll()
  beforeAll(async () => {
    server = await opening(() =>
      startDevServerShared({
        files: {
          ...startRequestFiles,
          ...files,
          'src/entry.ts': `${files['src/entry.ts']}\nexport { getRouter } from './router'\n`,
        },
        start: {
          router: { entry: 'entry.ts' },
          importProtection: recorded.importProtection,
        },
      }),
    )
    await server.load('/src/entry.ts')
    await server.import('/src/entry.ts', 'ssr')
  })

  test.each([
    ['client', 'leaky'],
    ['server', 'server-leaky'],
  ])(
    'the %s reports only the use it keeps, not the uses inside the boundaries it drops',
    (env, file) => {
      const reported = distinct(
        reportedImporters({ root: server.root, ...recorded }),
      )
      expect(reported.filter((entry) => entry.startsWith(`${env} `))).toEqual([
        `${env} src/cases/${file}.ts`,
      ])
    },
  )

  test("the server keeps a handler's use: the handler runs with the real module", async () => {
    const { fn } = await server.import(
      `/src/cases/client-${slug('createServerFn().handler')}.ts`,
      'ssr',
    )
    expect(await inDevRequest(server, () => fn())).toBe('REAL_server-sdk')
  })
})

describe('rsbuild dev', () => {
  test('each environment reports only the use it keeps', async () => {
    const recorded = violationRecorder(importProtection)
    const server = await startRsbuildDevServer({
      files,
      importProtection: recorded.importProtection,
    })
    expect(
      distinct(reportedImporters({ root: server.root, ...recorded })).sort(),
    ).toEqual(['client src/cases/leaky.ts', 'server src/cases/server-leaky.ts'])
  })
})
