/** Import-protection build cases main gets wrong, fixed today (KNOWN-BUGS.md). */
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import {
  inEnvironment,
  rejection,
  reportedViolations,
} from '../../importProtection/start-apps'

/** Options of a build that denies `files` to the client and fails on a violation. */
function denyToClient(files: Array<string>) {
  return { importProtection: { behavior: 'error', client: { files } } } as const
}

/** Same as `denyToClient`, mocking the denied modules instead. */
function mockToClient(files: Array<string>) {
  return { importProtection: { behavior: 'mock', client: { files } } } as const
}

/** A denied module whose code marks the bundle it is in. */
const corpusModule = `function initialize() {
  ;(globalThis as Record<string, unknown>).corpusInitialized = true
  return () => 'MARK_CORPUS' + Math.random()
}
export const corpus = /*#__PURE__*/ initialize()
`

/** The client entry re-exports a server fn of `layout.ts`, whose unused `size` uses `corpus.ts`. */
const droppedCorpusFiles = {
  'src/corpus.ts': corpusModule,
  'src/layout.ts': `import { createServerFn } from '@tanstack/react-start'
import { corpus } from './corpus'
export const size = () => corpus()
export const nav = createServerFn().handler(async () => 1)
`,
  'src/entry.ts': `export { nav } from './layout'\n`,
}

describe.each(startBundlers)('%s build', (bundler) => {
  // Main bug: an unused denied module fails the build (issue #8101).
  test('a denied module the client bundle drops does not fail the build', async () => {
    const { client } = await buildStart({
      bundler,
      files: droppedCorpusFiles,
      entry: 'src/entry.ts',
      start: denyToClient(['**/corpus.ts']),
    })
    expect(client.where('MARK_CORPUS')).toBe('nowhere')
  })

  // Main bug: mock code ships for unused imports, with reports. The `used` builds are controls.
  test('in mock mode, an unused denied module leaves nothing in the client bundle and no warning', async () => {
    const mocked = await buildStart({
      bundler,
      files: droppedCorpusFiles,
      entry: 'src/entry.ts',
      start: mockToClient(['**/corpus.ts']),
    })
    const usedFiles = {
      ...droppedCorpusFiles,
      'src/entry.ts': `export { size } from './layout'\n`,
    }
    const used = await buildStart({
      bundler,
      files: usedFiles,
      entry: 'src/entry.ts',
      start: mockToClient(['**/corpus.ts']),
    })
    const usedDisabled = await buildStart({
      bundler,
      files: usedFiles,
      entry: 'src/entry.ts',
      start: { importProtection: { enabled: false } },
    })
    expect(reportedViolations(inEnvironment(used, 'client'))).toHaveLength(1)
    expect(
      (
        await used.client.run(
          `${describeValuePrelude}\nreturn describeValue(entry.size(), 'MARK_CORPUS')`,
        )
      ).result,
    ).toBe('a safe mock')
    expect(
      (await usedDisabled.client.run('return entry.size()')).result,
    ).toContain('MARK_CORPUS')
    expect(reportedViolations(mocked)).toEqual([])
    expect(problems(mocked.diagnostics).map(({ text }) => text)).toEqual([])
    expect(mocked.client.where('MARK_CORPUS')).toBe('nowhere')
    expect(
      (await mocked.client.run('return globalThis.corpusInitialized ?? null'))
        .result,
    ).toBe(null)
  })

  // Main bug: the real module ships in a lazy chunk, silently (KNOWN-BUGS.md).
  test('a client dynamic import of a denied specifier fails the build, reporting one client violation', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'node_modules/db-lib/package.json': JSON.stringify({
            name: 'db-lib',
            type: 'module',
            exports: { '.': './index.js' },
          }),
          'node_modules/db-lib/index.js': `export const secret = () => 'MARK_SECRET'\n`,
          'src/entry.ts': `export const read = () => import('db-lib').then((m) => m.secret())\n`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: { client: { specifiers: ['db-lib'] } } },
      }),
    )
    expect(
      reportedViolations(error).map(({ environment }) => environment),
    ).toEqual(['client'])
  })

  // Main bug: a denied `*.server.json` ships, and a `*.server.cjs` fails the build.
  test.for([
    [
      'json',
      `{ "secret": "MARK_SECRET" }\n`,
      `import data from './secret.server.json'
const secret = data.secret`,
    ],
    [
      'cjs',
      `exports.secret = () => 'MARK_SECRET'\n`,
      `import { secret } from './secret.server.cjs'`,
    ],
  ])(
    'in mock mode, a denied .server.%s file is mocked, with a warning',
    async ([ext, code, use]) => {
      const build = await buildStart({
        bundler,
        files: {
          [`src/secret.server.${ext}`]: code!,
          'src/entry.ts': `${use}
export const read = () => secret
`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
      })
      const { client } = build
      expect({
        warned: reportedViolations(inEnvironment(build, 'client')).length > 0,
        hasRealCode: client.where('MARK_SECRET') !== 'nowhere',
        read: (
          await client.run(`${describeValuePrelude}
return describeValue(entry.read(), 'MARK_SECRET')`)
        ).result,
      }).toEqual({ warned: true, hasRealCode: false, read: 'a safe mock' })
    },
  )

  // (a non-code target has no module of its own an import could vouch for: SPEC J6.7)
  test('allowImport is not asked about an import of a denied .server.json file: it stays mocked', async () => {
    const asked: Array<unknown> = []
    const { client } = await buildStart({
      bundler,
      files: {
        'src/secret.server.json': `{ "secret": "MARK_SECRET" }\n`,
        'src/entry.ts': `import data from './secret.server.json'
export const read = () => data.secret
`,
      },
      entry: 'src/entry.ts',
      start: {
        importProtection: {
          behavior: 'mock',
          mockAccess: 'off',
          allowImport: (info) => {
            asked.push(info)
            return true
          },
        },
      },
    })
    expect({
      asked: asked.length,
      hasRealCode: client.where('MARK_SECRET') !== 'nowhere',
    }).toEqual({ asked: 0, hasRealCode: false })
  })
})

// (Vite's own asset types: a file of one is no code, as `.png` is)
test.each(['webmanifest', 'mov'])(
  'vite build: allowImport is not asked about an import of a denied .server.%s asset',
  async (extension) => {
    const asked: Array<unknown> = []
    const built = await buildStart({
      bundler: 'vite',
      files: {
        [`src/poster.server.${extension}`]: `{ "name": "MARK_SECRET" }\n`,
        'src/entry.ts': `import poster from './poster.server.${extension}'
;(globalThis as any).poster = poster
`,
      },
      entry: 'src/entry.ts',
      start: {
        importProtection: {
          behavior: 'mock',
          mockAccess: 'off',
          allowImport: (info) => {
            asked.push(info)
            return true
          },
        },
      },
    })
    expect({
      asked: asked.length,
      violations: built.violations.length,
    }).toEqual({ asked: 0, violations: 1 })
  },
)
