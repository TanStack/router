/**
 * A pattern importer of a denied file gets its shared module, the mock, whatever
 * another import of the file gets: an exempt importer the app stops importing in
 * a watch build changes nothing for it (SPEC J6.7). The steady state, the edit
 * case in dev and the location: unchecked-importers.test.ts,
 * one-content-per-id(-dev).test.ts.
 */
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'

import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'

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
