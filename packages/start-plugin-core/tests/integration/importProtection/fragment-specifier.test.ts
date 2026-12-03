// A specifier with a URL fragment (`./secrets.ts#x`) is judged and compiled as the file: Vite's
// id keeps the fragment, so the rules judge the id and the id cut at its last `#`.
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { reportedViolations } from '../../importProtection/start-apps'
import { secretServerModule } from './hosts'
import type { StartBuildError, StartBundler } from '../../build-harness'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const build = (
  bundler: StartBundler,
  files: Record<string, string>,
  importProtection: ImportProtectionOptions = {},
) =>
  buildStart({
    bundler,
    files,
    entry: 'src/entry.ts',
    start: { importProtection },
  })

const importer = expect.stringMatching(/^src\/entry\.ts\b/)

/** The build's error, asserted. */
async function failure(build: Promise<unknown>): Promise<StartBuildError> {
  const error = await build.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error, 'the build fails').toBeInstanceOf(Error)
  return error as StartBuildError
}

describe.each(startBundlers)(
  '%s build: an import with a #fragment',
  (bundler) => {
    test.each<[string, Record<string, string>, ImportProtectionOptions?]>([
      [
        'its server-only marker',
        {
          'src/secrets.ts': `import '@tanstack/react-start/server-only'
export const API_KEY = 'MARK_SECRET'
`,
          'src/entry.ts': `import { API_KEY } from './secrets.ts#x'
;(globalThis as any).key = API_KEY
`,
        },
      ],
      [
        'a rule naming its extension',
        {
          'src/db.server.ts': secretServerModule,
          'src/entry.ts': `import { secret } from './db.server.ts#x'
;(globalThis as any).secret = secret
`,
        },
        { client: { files: ['**/*.server.ts'] } },
      ],
    ])(
      'of a file %s denies fails the build, naming the importer',
      async (_, files, importProtection) => {
        const error = await failure(build(bundler, files, importProtection))
        expect(reportedViolations(error)).toEqual([
          { environment: 'client', importer },
        ])
      },
    )

    // (the file is code: an import may vouch for it, as for `./db.server.ts`)
    test('of a file a rule denies, which allowImport allows, gets the real module, asked once', async () => {
      const asked: Array<string> = []
      const { client } = await build(
        bundler,
        {
          'src/db.server.ts': `export default () => 'MARK_SECRET'\n`,
          'src/entry.ts': `import secret from './db.server.ts#x'
;(globalThis as any).secret = secret
`,
        },
        {
          client: { files: ['**/*.server.ts'] },
          allowImport: (info) => {
            asked.push(info.specifier)
            return true
          },
        },
      )
      expect({
        asked,
        real: client.where('MARK_SECRET') !== 'nowhere',
      }).toEqual({ asked: ['./db.server.ts#x'], real: true })
    })

    test('of a file a rule denies, from an importer ignoreImporters exempts, gets the real module', async () => {
      const { client } = await build(
        bundler,
        {
          'src/db.server.ts': secretServerModule,
          'src/generated/reader.ts': `import { secret } from '../db.server.ts#x'
export const read = () => secret()
`,
          'src/entry.ts': `import { read } from './generated/reader'
;(globalThis as any).read = read
`,
        },
        {
          client: { files: ['**/*.server.ts'] },
          ignoreImporters: ['**/generated/*.ts'],
        },
      )
      expect(client.where('MARK_SECRET')).not.toBe('nowhere')
    })

    test('of a module defining a server function is its client call, without its handler', async () => {
      const { client } = await build(bundler, {
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const getSecret = createServerFn().handler(async () => 'MARK_HANDLER')
`,
        'src/entry.ts': `import { getSecret } from './fns.ts#x'
;(globalThis as any).getSecret = getSecret
`,
      })
      expect(client.where('MARK_HANDLER')).toBe('nowhere')
    })

    // (the importer is outside the scope: the file's text is judged by
    // itself; a webpack-family request reads `#x?raw` as a fragment)
    test.runIf(bundler === 'vite')(
      'of a marked file as ?raw text from an unchecked importer is reported, and the text is not in the client',
      async () => {
        const built = await build(
          bundler,
          {
            'src/secrets.ts': `import '@tanstack/react-start/server-only'
export const API_KEY = 'MARK_SECRET'
`,
            'lib/reader.ts': `import raw from '../src/secrets.ts#x?raw'
export const text = raw
`,
            'src/entry.ts': `import { text } from '../lib/reader'
;(globalThis as any).text = text
`,
          },
          { behavior: 'mock', mockAccess: 'off' },
        )
        expect({
          reported: built.violations.length > 0,
          leaked: built.client.where('MARK_SECRET'),
        }).toEqual({ reported: true, leaked: 'nowhere' })
      },
    )
  },
)

describe.each(startBundlers)(
  '%s build: an app under a directory named C#',
  (bundler) => {
    test('an import of a .server file fails the build, naming the importer', async () => {
      const error = await failure(
        buildStart({
          bundler,
          workspace: { app: 'C#/app', files: {} },
          files: {
            'src/db.server.ts': secretServerModule,
            'src/entry.ts': `import { secret } from './db.server'
;(globalThis as any).secret = secret
`,
          },
          entry: 'src/entry.ts',
        }),
      )
      expect(reportedViolations(error)).toEqual([
        { environment: 'client', importer },
      ])
    })
  },
)
