/**
 * Vite dev mocks in the browser (SPEC J6.3, J6.8): a denied client import gets
 * a safe mock, a call is reported with `mockAccess`'s severity naming the
 * import, and with `mockAccess: 'off'` no use is reported or has a side effect.
 */
import { afterAll, describe, expect, test } from 'vitest'
import { mentionsFile } from '@tanstack/compiler-test-utils/diagnostics'
import { startDevServerShared } from '../../dev-server'
import {
  expectMockAccess,
  probeMockPrelude,
  safeMock,
  warningsAndErrors,
} from '../../importProtection/mock-helpers'
import { clientFixturePlugin, runViteClient } from './client-pages'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'

const files = {
  'node_modules/db-lib/package.json': JSON.stringify({
    name: 'db-lib',
    type: 'module',
    exports: { '.': './index.js' },
  }),
  'node_modules/db-lib/index.js': `export const query = () => 'MARK_LIB'\n`,
  'src/secret.server.ts': `export const getSecret = () => 'MARK_SECRET'
export const api = { Client: class {} }
`,
  'src/uses.ts': `import { api, getSecret } from './secret.server'
import { query } from 'db-lib'
export const denied = { getSecret, api, query }
`,
  'src/entry.ts': `export { denied } from './uses'\n`,
}

const deniedImports = [
  {
    name: 'getSecret',
    specifier: './secret.server',
    file: 'src/secret.server.ts',
  },
  { name: 'query', specifier: 'db-lib' },
] as const

const servers = new Map<string, Promise<DevServer>>()
afterAll(() =>
  Promise.all(
    [...servers.values()].map((server) =>
      server.then(
        (opened) => opened.close(),
        () => {},
      ),
    ),
  ),
)

function serverOf(mockAccess: ImportProtectionOptions['mockAccess']) {
  const key = String(mockAccess)
  let server = servers.get(key)
  if (!server) {
    server = startDevServerShared({
      files,
      browser: true,
      plugins: [clientFixturePlugin],
      start: {
        router: { entry: 'entry.ts' },
        importProtection: { client: { specifiers: ['db-lib'] }, mockAccess },
      },
    })
    servers.set(key, server)
  }
  return server
}

async function inPage(
  mockAccess: ImportProtectionOptions['mockAccess'],
  name: string,
  script: string,
) {
  const server = await serverOf(mockAccess)
  const { result, diagnostics } = await runViteClient(
    server,
    '/src/entry.ts',
    `${probeMockPrelude}
const value = entry.denied.${name}
${script}`,
  )
  return {
    result,
    logged: warningsAndErrors(diagnostics),
    all: diagnostics.map(({ severity, text }) => `${severity}: ${text}`),
  }
}

const modes = ['error', 'warn', 'off'] as const

describe.each(deniedImports)('a client import of $specifier', (denied) => {
  test.each(modes)(
    'mockAccess %s: the client gets a safe mock, and what it gives is one too',
    async (mockAccess) => {
      const { result } = await inPage(
        mockAccess,
        denied.name,
        `return [probeMock(value, 'MARK_'), probeMock(value(), 'MARK_'), probeMock(value.member, 'MARK_')]`,
      )
      expect(result).toEqual([safeMock, safeMock, safeMock])
    },
  )

  test.each([
    { mockAccess: 'error', severity: 'error' },
    { mockAccess: 'warn', severity: 'warning' },
  ] as const)(
    'mockAccess $mockAccess: a call in the client is reported as an $severity naming the import',
    async ({ mockAccess, severity }) => {
      const { logged } = await inPage(mockAccess, denied.name, `value()`)
      expect([...new Set(logged.map((entry) => entry.severity))]).toEqual([
        severity,
      ])
      expectMockAccess(logged, {
        severity,
        specifier: denied.specifier,
        ...('file' in denied && {
          file: denied.file,
          root: (await serverOf(mockAccess)).root,
        }),
      })
    },
  )

  test('the report of a call in dev names the importer', async () => {
    const { logged } = await inPage('error', denied.name, `value()`)
    const root = (await serverOf('error')).root
    expect(
      logged.some(({ text }) => mentionsFile(text, 'src/uses.ts', { root })),
    ).toBe(true)
  })

  // Control: the same page without the uses logs exactly as much.
  test('mockAccess off: no use is reported, and the uses have no side effect', async () => {
    const control = await inPage('off', denied.name, `return []`)
    const { logged, all, result } = await inPage(
      'off',
      denied.name,
      `const before = new Set(Object.getOwnPropertyNames(globalThis))
value()
String(value)
value.toString()
new value()
value.written = 1
String(value.member())
new value.Client()
return Object.getOwnPropertyNames(globalThis).filter((name) => !before.has(name))`,
    )
    expect(logged).toEqual([])
    expect(all).toEqual(control.all)
    expect(result).toEqual([])
  })
})
