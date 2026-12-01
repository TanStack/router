/**
 * A pattern importer of a denied file gets its shared module, the mock, whatever
 * another import of the file gets: an orphaned exempt importer, a removed exempt
 * split component or a removed allowed import changes nothing for it (SPEC J6.7).
 */
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  diagnosticPosition,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rejection } from '../../importProtection/start-apps'

import {
  denied,
  deniedModule,
  named,
  options,
  patternImporter,
  plainImporter,
  uses,
} from './served-verdict-app'

/** Checked `mid` re-exports exempt `generated/reg` (plain import of the file), exempt `generated/glob` has a pattern import; `orphaned` drops `reg`. */
function orphanApp(bundler: 'vite' | 'rsbuild', lazy = false) {
  return {
    [denied]: deniedModule,
    'src/generated/reg.ts': plainImporter('generated'),
    'src/mid.ts': `export { viaPlain } from './generated/reg'\n`,
    'src/other.ts': `export const other = 1\n`,
    'src/generated/glob.ts': patternImporter(bundler, '../', lazy),
    'src/entry.ts': `import { viaPlain } from './mid'
import { viaGlob } from './generated/glob'
import { other } from './other'
export { viaPlain, viaGlob, other }
;(globalThis as any).uses = { plain: viaPlain, glob: viaGlob }
`,
    'src/router.ts': `import './entry'
export const getRouter = () => undefined
`,
  }
}
const orphaned = { 'src/mid.ts': `export const viaPlain = () => 'none'\n` }
const touched = { 'src/other.ts': `export const other = 2\n` }

const mockedForPattern = {
  uses: { plain: 'none', glob: ['mock'] },
  problems: [`warning ${denied}`],
  where: 'nowhere',
}

async function watched(
  bundler: 'vite' | 'rsbuild',
  files: Record<string, string>,
  importProtection: ReturnType<typeof options>,
  watchEdits: Parameters<typeof buildStart>[0]['watchEdits'],
) {
  const build = await buildStart({
    bundler,
    files,
    entry: 'src/entry.ts',
    start: { importProtection },
    watchEdits,
  })
  return {
    uses: await uses(build),
    problems: [...new Set(problems(build.diagnostics).map(named))],
    where: build.client.where('MARK_SECRET'),
  }
}

describe('an exempt importer the app no longer imports', () => {
  test('rsbuild build --watch: the pattern importer gets the mock, with a warning', async () => {
    expect(
      await watched('rsbuild', orphanApp('rsbuild'), options('mock'), orphaned),
    ).toEqual(mockedForPattern)
  })

  test('vite build --watch: a later save: the pattern importer gets the mock, with a warning', async () => {
    expect(
      await watched('vite', orphanApp('vite'), options('mock'), [
        { edits: orphaned },
        { edits: touched },
      ]),
    ).toEqual(mockedForPattern)
  })
})

/** An exempt route whose split component imports the denied file, and exempt `generated/glob`'s pattern import. */
function routeApp(bundler: 'vite' | 'rsbuild') {
  return {
    [denied]: deniedModule,
    'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../lib/db.server'
export const Route = createFileRoute('/')({
  component: () => String(secret()),
})
`,
    'src/generated/glob.ts': patternImporter(bundler, '../', false),
    'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
    'src/entry.ts': `export { routeTree } from './routeTree.gen'
export { viaGlob } from './generated/glob'
`,
  }
}
const componentRemoved = {
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({})
`,
}

describe.each(['vite', 'rsbuild'] as const)(
  '%s build --watch: an exempt route split component removed',
  (bundler) => {
    test('the pattern importer gets the mock, with a warning', async () => {
      const build = await buildStart({
        bundler,
        files: routeApp(bundler),
        entry: 'src/entry.ts',
        start: {
          importProtection: options('mock', {
            exclude: ['src/routes/**', 'src/generated/**'],
          }),
        },
        watchEdits:
          bundler === 'vite'
            ? [
                { edits: componentRemoved },
                {
                  edits: {
                    'src/entry.ts': `${routeApp(bundler)['src/entry.ts']}\n`,
                  },
                },
              ]
            : componentRemoved,
      })
      const { result } = await build.client.run(`return await entry.viaGlob()`)
      expect({
        glob: result,
        problems: [...new Set(problems(build.diagnostics).map(named))],
        where: build.client.where('MARK_SECRET'),
      }).toEqual({
        glob: ['mock'],
        problems: [`warning ${denied}`],
        where: 'nowhere',
      })
    })
  },
)

/** Checked `src/reg.ts`'s import of the file is allowed by `allowImport`; `removed` takes it out. */
function allowApp(bundler: 'vite' | 'rsbuild') {
  return {
    ...orphanApp(bundler),
    'src/reg.ts': plainImporter(''),
    'src/mid.ts': `export { viaPlain } from './reg'\n`,
  }
}
const allowReg = options('mock', {
  allowImport: (info) => info.importer.endsWith('src/reg.ts'),
})
const removed = { 'src/reg.ts': `export const viaPlain = () => 'none'\n` }

describe('an import allowImport allowed, removed', () => {
  test('rsbuild build --watch: the pattern importer gets the mock, with a warning', async () => {
    expect(
      await watched('rsbuild', allowApp('rsbuild'), allowReg, removed),
    ).toEqual(mockedForPattern)
  })

  test('vite build --watch, then a later save: the pattern importer gets the mock, with a warning', async () => {
    expect(
      await watched('vite', allowApp('vite'), allowReg, [
        { edits: removed },
        { edits: touched },
      ]),
    ).toEqual(mockedForPattern)
  })
})

describe('reports', () => {
  test.each(['vite', 'rsbuild'] as const)(
    '%s build: an exempt pattern importer alone gets the mock: the build fails at the file, located at its pattern import',
    async (bundler) => {
      const glob = patternImporter(bundler, '../', false)
      const failed = await rejection(
        buildStart({
          bundler,
          files: {
            [denied]: deniedModule,
            'src/generated/glob.ts': glob,
            'src/entry.ts': `export { viaGlob } from './generated/glob'\n`,
          },
          entry: 'src/entry.ts',
          start: { importProtection: options('error') },
        }),
      )
      expectDiagnostic(failed.diagnostics, { severity: 'error', file: denied })
      const { line, column } = diagnosticPosition(
        glob,
        bundler === 'vite' ? 'import.meta.glob' : 'import.meta.webpackContext',
      )
      expect(failed.diagnostics.map(({ text }) => text).join('\n')).toContain(
        `src/generated/glob.ts:${line}:${column}`,
      )
    },
  )
})
