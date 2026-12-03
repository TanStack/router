/**
 * SPEC J4.4 in Vite development: a by-id request compiles an unregistered file
 * only inside `srcDirectory` and outside `node_modules`, and refuses the rest
 * like an unknown id. Requests are real HTTP requests with the headers Start's
 * client RPC sends; a forged id swaps only the file.
 */
import path from 'node:path'
import { beforeAll, describe, expect, test } from 'vitest'
import { pluginReact } from '@rsbuild/plugin-react'
import { closeAfterAll } from '../file-end'
import { startDevServerShared, startRequestFiles } from '../dev-server'
import { startRsbuildStartDevServerShared } from '../rsbuild-dev-server'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

const timeout = 60_000

const ranKey = '__devFnScopeRan'

const fnModule = (
  name: string,
) => `import { createServerFn } from '@tanstack/react-start'
;(globalThis.${ranKey} ??= []).push('${name}')
export const internal = createServerFn().handler(() => 'MARK_${name}')
`

const packageJson = (name: string) =>
  JSON.stringify({ name, type: 'module', exports: { './fns': './fns.js' } })

const files = {
  ...startRequestFiles,
  'src/fns.ts': fnModule('APP'),
  'src/other.ts': fnModule('OTHER'),
  'src/broken.ts': `import { createServerFn } from '@tanstack/react-start'
export const internal = createServerFn().handler(() => 'MARK_BROKEN'
`,
  'scripts/admin.ts': fnModule('ADMIN'),
  'scripts/dotdot.ts': fnModule('DOTDOT'),
  'scripts/absolute.ts': fnModule('ABSOLUTE'),
  'scripts/linked.ts': fnModule('LINKED'),
  'node_modules/evil-pkg/package.json': packageJson('evil-pkg'),
  'node_modules/evil-pkg/fns.js': fnModule('EVIL'),
  'node_modules/evil-pkg/dotdot.js': fnModule('EVIL_DOTDOT'),
  'node_modules/evil-pkg/linked.js': fnModule('EVIL_LINKED'),
  'node_modules/lib-pkg/package.json': packageJson('lib-pkg'),
  'node_modules/lib-pkg/fns.js': fnModule('LIB'),
}

const symlinks = {
  'src/linked.ts': 'scripts/linked.ts',
  'src/evil-linked.js': 'node_modules/evil-pkg/linked.js',
}

interface DevId {
  f: string
  k: string
}

const decode = (id: string): DevId =>
  JSON.parse(Buffer.from(id, 'base64url').toString('utf8'))
const encode = (id: DevId) =>
  Buffer.from(JSON.stringify(id), 'utf8').toString('base64url')

async function callAt(
  url: string,
  id: string,
  refusal: string,
): Promise<string> {
  const response = await fetch(new URL(`/_serverFn/${id}`, url), {
    headers: {
      'x-tsr-serverFn': 'true',
      'sec-fetch-site': 'same-origin',
      accept: 'application/json',
    },
  })
  const body = await response.text()
  if (response.status === 200) {
    return /MARK_\w+/.exec(body)?.[0] ?? body
  }
  expect(response.status).toBe(500)
  expect(body).toContain(refusal)
  return 'refused'
}

const outOfScope: Array<[string, string, string]> = [
  ['a file in the root outside src', 'scripts/admin.ts', 'scripts/admin.ts'],
  [
    'a package fn nothing compiled',
    'node_modules/evil-pkg/fns.js',
    'node_modules/evil-pkg/fns.js',
  ],
  ['a `..` escape out of src', 'src/../scripts/dotdot.ts', 'scripts/dotdot.ts'],
  [
    'a `..` escape into node_modules',
    'src/../node_modules/evil-pkg/dotdot.js',
    'node_modules/evil-pkg/dotdot.js',
  ],
  ['an absolute path outside src', 'ABSOLUTE', 'scripts/absolute.ts'],
  ['a symlink in src to a file outside', 'src/linked.ts', 'scripts/linked.ts'],
  [
    'a symlink in src into node_modules',
    'src/evil-linked.js',
    'node_modules/evil-pkg/linked.js',
  ],
]

const ran = () =>
  ((globalThis as Record<string, unknown>)[ranKey] as
    | Array<string>
    | undefined) ?? []

describe('vite dev: by-id requests', () => {
  let server: DevServer
  let appId: string

  async function clientId(url: string): Promise<string> {
    const { status, body } = await server.fetch(url)
    expect(status).toBe(200)
    const ids = [...body.matchAll(/ClientServerFn\(\s*"([^"]+)"/g)]
    expect(ids).toHaveLength(1)
    return ids[0]![1]!
  }

  const naming = (file: string) => encode({ ...decode(appId), f: file })

  const call = (id: string) =>
    callAt(server.url!, id, 'Server function info not found for')

  const opening = closeAfterAll()
  beforeAll(async () => {
    server = await opening(() =>
      startDevServerShared({
        listen: true,
        files,
        symlinks,
      }),
    )
    appId = await clientId('/src/fns.ts')
    expect(decode(appId).f).toBe('src/fns.ts')
  }, timeout)

  test('the app fn the client compiled answers (control)', async () => {
    expect(await call(appId)).toBe('MARK_APP')
  })

  test('an id naming a file in src that nothing imports compiles it and answers', async () => {
    expect(await call(naming('src/other.ts'))).toBe('MARK_OTHER')
  })

  test('an id naming a file in src that fails to compile is refused naming the file', async () => {
    expect(await callAt(server.url!, naming('src/broken.ts'), 'broken.ts')).toBe(
      'refused',
    )
  })

  test.each(outOfScope)('refuses %s', async (_, forged, reached) => {
    const file = forged === 'ABSOLUTE' ? server.file(reached) : forged
    expect(await call(naming(file))).toBe('refused')
    expect(await call(naming(reached))).toBe('refused')
    const name = /MARK_(\w+)/.exec(await server.read(reached))![1]
    expect(ran()).not.toContain(name)
  })

  test('a package fn answers once the client compiled its module in the session', async () => {
    const id = naming('node_modules/lib-pkg/fns.js')
    expect(await call(id)).toBe('refused')
    expect(await clientId('/node_modules/lib-pkg/fns.js')).toBe(id)
    expect(await call(id)).toBe('MARK_LIB')
  })

  // Last: it restarts the server.
  test('an app fn id from before a restart answers on the new server', async () => {
    await server.vite.restart()
    expect(await call(appId)).toBe('MARK_APP')
  })
})

/**
 * Rsbuild's dev resolver is a manifest of registered server fns: every id above
 * is refused there.
 */
describe('rsbuild dev: by-id requests', () => {
  let server: RsbuildDevServer
  const naming = (file: string) => encode({ f: file, k: 'internal' })
  const call = (id: string) =>
    callAt(server.url!, id, 'Server function info not found')

  const openServer = closeAfterAll()
  beforeAll(async () => {
    const { 'harness/server-entry.ts': _, ...appFiles } = files
    server = await openServer(() =>
      startRsbuildStartDevServerShared({
        browser: true,
        config: { plugins: [pluginReact()] },
        files: { ...appFiles, 'src/entry.ts': `import './fns'\n` },
        symlinks,
      }),
    )
  }, timeout)

  test('the app fn the client compiled answers (control)', async () => {
    expect(await call(naming('src/fns.ts'))).toBe('MARK_APP')
  })

  test.each([
    ['a file in src that nothing imports', 'src/other.ts', 'src/other.ts'],
    ...outOfScope,
  ])('refuses %s', async (_, forged, reached) => {
    const file =
      forged === 'ABSOLUTE' ? path.join(server.root, reached) : forged
    expect(await call(naming(file))).toBe('refused')
    expect(await call(naming(reached))).toBe('refused')
  })
})
