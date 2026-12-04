/**
 * Server fns in a real `vite build` of a Start app, served by Start's preview
 * server to a hydrated page (SPEC J4.4, G7). No row for a directory name with
 * `#`: Vite's resolver cuts a path at its first `#` outside `node_modules`.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { closeAfterAll } from '../file-end'
import {
  StartBuildError,
  callByIdExports,
  startBundlers,
} from '../build-harness'
import { buildStart } from '../build-start'
import {
  callFromClient,
  callServerFnThroughCallers,
  createStartHost,
  inPage,
  serverFnUrls,
} from '../regression-helpers'
import type { StartCase, StartHost } from '../regression-helpers'

const head = `import { createServerFn } from '@tanstack/react-start'\n`
const existing = `export const load = createServerFn().handler(async () => 'load')
export const save = createServerFn().handler(async () => 'save')`

interface DefaultCases {
  noHmr: StartCase
  versions: Array<{ startCase: StartCase; names: Array<string> }>
  sourceNames: StartCase
  trailing: Array<{ end: string; startCase: StartCase }>
}

let defaultHost: StartHost
const openDefaultHost = closeAfterAll()
let defaults: DefaultCases

beforeAll(async () => {
  defaultHost = await openDefaultHost(() => createStartHost({ serve: false }))
  defaults = {
    noHmr: await defaultHost.case({
      'module.tsx': `${head}export const getPosts = createServerFn().handler(async () => 'posts')`,
    }),
    versions: [
      {
        startCase: await defaultHost.case({
          'module.tsx': `${head}${existing}`,
        }),
        names: ['load', 'save'],
      },
      {
        startCase: await defaultHost.case({
          'module.tsx': `${head}export const added = createServerFn().handler(async () => 'added')\n${existing}`,
        }),
        names: ['load', 'save', 'added'],
      },
    ],
    sourceNames: await defaultHost.case({
      'module.tsx': `${head}export const loadSecretReport = createServerFn().handler(async () => 1)`,
    }),
    trailing: [
      {
        end: '\n// trailing',
        startCase: await defaultHost.case({
          'module.tsx': `${head}export const fn = createServerFn().handler(async () => 'handler')\n// trailing`,
        }),
      },
      {
        end: '\r\n// trailing',
        startCase: await defaultHost.case({
          'module.tsx': `${head}export const fn = createServerFn().handler(async () => 'handler')\r\n// trailing`,
        }),
      },
    ],
  }
  await defaultHost.preview()
}, 120_000)

describe('production builds', () => {
  // SPEC R7, G7: the built page touches no dev-only support.
  test('build providers have no dev HMR code', async () => {
    expect(await callFromClient(defaults.noHmr, 'module.getPosts')).toBe(
      'posts',
    )
    expect(await defaultHost!.devSupportTouches()).toEqual([])
  })

  // Editing the module changes the effective input, so ids need not survive the
  // edit (SPEC J4.4, G4).
  test('build: each version of a module runs its own handlers by id, and the client and server agree on its ids', async () => {
    for (const { startCase, names } of defaults.versions) {
      const read = `Object.fromEntries(${JSON.stringify(names)}.map((name) => [name, module[name].url]))`
      const clientUrls = await inPage(startCase, `return ${read}`)
      const ssr = await startCase.ssr()
      expect(
        Object.fromEntries(names.map((name) => [name, ssr[name].url])),
      ).toEqual(clientUrls)
      for (const name of names) {
        expect(
          await callServerFnThroughCallers(startCase, `module.${name}`),
          name,
        ).toBe(name)
      }
    }
  })

  test('build ids do not ship source names', async () => {
    const [url] = await serverFnUrls(defaults.sourceNames)
    const id = url!.split('/').filter(Boolean).at(-1)!
    for (const text of [id, Buffer.from(id, 'base64url').toString('latin1')]) {
      expect(text).not.toMatch(/loadSecretReport|module|src/)
    }
    expect(
      await callFromClient(defaults.sourceNames, 'module.loadSecretReport'),
    ).toBe(1)
  })

  test.each([0, 1])(
    'build: a provider for a module ending in a line comment without a newline (%#)',
    async (index) => {
      const { startCase } = defaults.trailing[index]!
      expect(await callServerFnThroughCallers(startCase, 'module.fn')).toBe(
        'handler',
      )
    },
  )
})

// D-19: two query variants of one file would give its server fns one id each, for two handlers
describe.each(startBundlers)('%s build', (bundler) => {
  // (`?v=`: the version query Vite's dev server adds is no variant in dev only)
  test.each([
    ['a', 'b'],
    ['v=1', 'v=2'],
  ])(
    'two query variants of one file (?%s, ?%s) defining a server fn fail the build, naming the file',
    async (qa, qb) => {
      const error: unknown = await buildStart({
        bundler,
        files: {
          'src/rpc.ts': `${head}export const load = createServerFn().handler(async () => 'load')\n`,
          'src/client-entry.ts': `export { load as a } from './rpc.ts?${qa}'
export { load as b } from './rpc.ts?${qb}'
`,
          'src/ssr-entry.ts': `export { load as a } from './rpc.ts?${qa}'
export { load as b } from './rpc.ts?${qb}'
${callByIdExports}`,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      }).then(
        () => expect.fail('the build succeeded'),
        (e: unknown) => e,
      )
      if (!(error instanceof StartBuildError)) {
        throw error
      }
      expectDiagnostic(error.diagnostics, {
        severity: 'error',
        file: 'src/rpc.ts',
        root: error.root,
      })
    },
  )
})
