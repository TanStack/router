/**
 * Which client imports of a server-only-marked module a real Start build checks:
 * each in-scope importer is reported; an `ignoreImporters` exempt is neither
 * reported nor mocked (SPEC J6.7).
 */
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { expectDiagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import {
  distinct,
  expectMarkerViolation,
  expectViolationsAt,
  locationIn,
  rejection,
  reportedImporters,
  reportedViolations,
  traceFromEntry,
  violationsOf,
} from '../../importProtection/start-apps'
import { clientRead, deniedModules, everyChannel, importersIn } from './hosts'
import type { ViolationInfo } from '../../importProtection/public-types'

describe.each(startBundlers)('%s build, server-only marker', (bundler) => {
  const marked = deniedModules['a server-only-marked module'].files

  /** The importer a violation blames: the importer, or the trace step importing the marked module (SPEC J6.5). */
  const blamedImporter = (info: ViolationInfo) => {
    const fromRoot = (file: string | undefined) =>
      file
        ?.split(path.sep)
        .join('/')
        .replace(/^.*?\/(?=src\/)/, '')
    const importer = fromRoot(info.importer)
    return importer === 'src/marked.ts'
      ? fromRoot(traceFromEntry(info).at(-2)?.file)
      : importer
  }

  const ignoredAndOther = {
    ...marked,
    'src/ignored.ts': `import { secret } from './marked'\nexport const a = () => secret()\n`,
    'src/other.ts': `import { secret } from './marked'\nexport const b = () => secret()\n`,
    'src/entry.ts': `export { a } from './ignored'\nexport { b } from './other'\n`,
  }

  test('imported by an ignored importer and another importer fails the build', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: ignoredAndOther,
        entry: 'src/entry.ts',
        start: { importProtection: { ignoreImporters: ['**/ignored.ts'] } },
      }),
    )
    const importers = reportedImporters(error)
    expect(importers).not.toEqual([])
    expect(importers).not.toContain('client src/ignored.ts')
  })

  // Main bug: Rsbuild blames the exempt importer (KNOWN-BUGS.md).
  test('imported by an ignored importer and, further from the entry, another importer: the violation blames the other importer', async () => {
    const seen: Array<ViolationInfo> = []
    await rejection(
      buildStart({
        bundler,
        files: {
          ...ignoredAndOther,
          'src/mid.ts': `export { b } from './other'\n`,
          'src/entry.ts': `export { a } from './ignored'\nexport { b } from './mid'\n`,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: {
            ignoreImporters: ['**/ignored.ts'],
            onViolation: (info) => {
              seen.push(info as ViolationInfo)
            },
          },
        },
      }),
    )
    expect(seen).not.toEqual([])
    expect(distinct(seen.map(blamedImporter))).toEqual(['src/other.ts'])
  })

  /** Only the exempt `src/ignored.ts` imports the marked module. */
  const ignoredOnly = {
    ...marked,
    'src/ignored.ts': `import { secret } from './marked'\nexport const read = () => secret()\n`,
    'src/entry.ts': `export { read } from './ignored'\n`,
  }

  test('imported only by an ignored importer does not fail the build', async () => {
    const build = await buildStart({
      bundler,
      files: ignoredOnly,
      entry: 'src/entry.ts',
      start: { importProtection: { ignoreImporters: ['**/ignored.ts'] } },
    })
    expect(reportedViolations(build)).toEqual([])
    expect(problems(build.diagnostics).map(({ text }) => text)).toEqual([])
  })

  // Main bug: an exempt importer gets a mock (KNOWN-BUGS.md).
  test('imported only by an ignored importer: the ignored importer gets the real module', async () => {
    expect(
      await clientRead(bundler, ignoredOnly, {
        importProtection: {
          behavior: 'mock',
          ignoreImporters: ['**/ignored.ts'],
        },
      }),
    ).toEqual({ hasRealCode: true, ranReal: true, warnings: [] })
  })

  // Main bug: exemptions stop working (Rsbuild) or leak to the other importer (Vite).
  test('in mock mode, an ignored importer gets the real module, another importer a safe mock, and only the other importer is reported', async () => {
    for (const entry of [
      `export { b } from './other'\nexport { a } from './mid-ignored'\n`,
      `export { a } from './mid-ignored'\nexport { b } from './other'\n`,
      `export { a } from './ignored'\nexport { b } from './other'\n`,
      `export { b } from './other'\nexport { a } from './ignored'\n`,
      `export { a } from './ignored'\nexport { b } from './mid'\n`,
    ]) {
      const seen: Array<ViolationInfo> = []
      const { client } = await buildStart({
        bundler,
        files: {
          ...ignoredAndOther,
          'src/entry.ts': entry,
          'src/mid.ts': `export { b } from './other'\n`,
          'src/mid-ignored.ts': `export { a } from './ignored'\n`,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: {
            behavior: 'mock',
            mockAccess: 'off',
            ignoreImporters: ['**/ignored.ts'],
            onViolation: (info) => {
              seen.push(info as ViolationInfo)
            },
          },
        },
      })
      const { result } = await client.run(`${describeValuePrelude}
return {
  ignored: describeValue(entry.a(), 'MARK_SECRET'),
  other: describeValue(entry.b(), 'MARK_SECRET'),
}`)
      expect({
        ...(result as object),
        reported: distinct(seen.map(blamedImporter)),
      }).toEqual({
        ignored: 'MARK_SECRET',
        other: 'a safe mock',
        reported: ['src/other.ts'],
      })
    }
  })

  test('imported by a split route component fails the build', async () => {
    const splitRoute = `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../marked'
export const Route = createFileRoute('/')({
  component: () => String(secret()),
})
`
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          ...marked,
          'src/routes/index.tsx': splitRoute,
          'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
          'src/entry.ts': `export { getRouter } from './router'\n`,
        },
        entry: 'src/entry.ts',
      }),
    )
    const [report, ...others] = violationsOf(error)
    expect(others).toEqual([])
    expectMarkerViolation(report!, {
      marker: 'src/marked.ts:1',
      use: locationIn('src/routes/index.tsx', splitRoute, 4, 'secret()'),
      imports: ['src/routes/index.tsx:2'],
    })
  })

  test('marking the client entry fails the build', async () => {
    const client = `import '@tanstack/react-start/server-only'
console.log('client')
`
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/client.ts': client,
          'src/entry.ts': `export const read = () => 'entry'\n`,
        },
        entry: 'src/entry.ts',
      }),
    )
    expect(reportedViolations(error)).toHaveLength(1)
    expectViolationsAt(error, [
      { environment: 'client', use: 'src/client.ts:1' },
    ])
  })

  // (a marker is its specifier written plainly: an escaped spelling marks nothing, decision 12-03)
  test('a client entry naming the marker with an escape builds', async () => {
    const built = await buildStart({
      bundler,
      files: {
        'src/client.ts': `import '@tanstack/react-start/server\\u002donly'
console.log('client')
`,
        'src/entry.ts': `export const read = () => 'entry'\n`,
      },
      entry: 'src/entry.ts',
    })
    expect(importersIn(built, 'client')).toEqual([])
  })

  // (a dynamic import of the marker marks nothing, in an entry as in any
  // other module: decision 11-26)
  test('a client entry importing the marker dynamically builds', async () => {
    const built = await buildStart({
      bundler,
      files: {
        'src/client.ts': `export const load = () => import('@tanstack/react-start/server-only')
console.log('client')
`,
        'src/entry.ts': `export const read = () => 'entry'\n`,
      },
      entry: 'src/entry.ts',
    })
    expect(importersIn(built, 'client')).toEqual([])
  })

  test('a module marked after an escaped spelling of the marker: the report names its marker import', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/marked.ts': `import '@tanstack/react-start/server\\u002donly'
export const a = 1

import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_SECRET'
`,
          'src/entry.ts': `import { secret } from './marked'\nexport const read = () => secret()\n`,
        },
        entry: 'src/entry.ts',
      }),
    )
    const deniedBy = error.message
      .split('\n')
      .filter((line) => line.includes('Denied by marker'))
    expect(deniedBy).toEqual([expect.stringContaining('src/marked.ts:4:8')])
  })

  // S08 C9: the flag is the compiler's, written by hand it changes nothing
  test.each<{ name: string; files: Record<string, string> }>([
    {
      name: 'a module the entry imports',
      files: {
        'src/marked.ts': `import '@tanstack/react-start/server-only?tss-real'
export const secret = () => 'MARK_SECRET'
`,
        'src/entry.ts': `import { secret } from './marked'\nexport const read = () => secret()\n`,
      },
    },
    {
      name: 'the client entry',
      files: {
        'src/client.ts': `import '@tanstack/react-start/server-only?tss-real'
console.log('client')
`,
        'src/entry.ts': `export const read = () => 'entry'\n`,
      },
    },
  ])(
    'a marker import written with the real flag marks $name: the build fails',
    async ({ files }) => {
      const error = await rejection(
        buildStart({ bundler, files, entry: 'src/entry.ts' }),
      )
      expect(reportedViolations(error)).toHaveLength(1)
    },
  )

  test("marking the client entry: the report blames the entry's marker import, not the marker module", async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          'src/client.ts': `import '@tanstack/react-start/server-only'
console.log('client')
`,
          'src/entry.ts': `export const read = () => 'entry'\n`,
        },
        entry: 'src/entry.ts',
      }),
    )
    // (the line naming what the marker denies: the entry, at its marker import)
    const deniedBy = error.message
      .split('\n')
      .filter((line) => line.includes('Denied by marker'))
    expect(deniedBy).toEqual([expect.stringContaining('src/client.ts:1:8')])
  })

  // SPEC G5.
  test('imported by a module that fails to compile: the build fails, naming the broken file and line', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files: {
          ...marked,
          'src/broken.ts': `import { secret } from './marked'
export const read = ( => secret()
`,
          'src/entry.ts': `export { read } from './broken'\n`,
        },
        entry: 'src/entry.ts',
      }),
    )
    expectDiagnostic(everyChannel(error), {
      severity: 'error',
      file: 'src/broken.ts',
      position: { line: 2 },
    })
  })
})
