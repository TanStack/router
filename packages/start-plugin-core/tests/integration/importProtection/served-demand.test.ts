/**
 * What makes a denied file compiled under its own id real: only importers the
 * compilation holds and imports there now count, so an orphaned exempt
 * importer, a removed exempt split component or a removed allowed import asks
 * for nothing in the next compilation. (Vite dev keeps the file real until a
 * restart: a documented limit.)
 */
import {
  captureDiagnostics,
  problems,
} from '@tanstack/compiler-test-utils/diagnostic-channel'
import {
  diagnosticPosition,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import {
  allowedPlain,
  app,
  compileTimeout,
  denied,
  deniedModule,
  holdUntilCompiled,
  named,
  options,
  outcomeOf,
  patternImporter,
  plainImporter,
  readScript,
  realForBoth,
  uses,
} from './served-verdict-app'
import { settledAcrossTurn } from './hosts'
import type { Plugin } from 'vite'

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

  test('rsbuild dev: the pattern importer gets the mock', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      browser: true,
      hmr: false,
      files: orphanApp('rsbuild', true),
      start: { importProtection: options('mock') },
    })
    const run = async () =>
      (
        (await captureDiagnostics(() => runInClient(server, readScript)))
          .result as { result: unknown }
      ).result
    expect(await run()).toEqual({
      plain: 'MARK_SECRET',
      glob: ['MARK_SECRET'],
    })
    await settledAcrossTurn(server)
    await server.edit(orphaned)
    await settledAcrossTurn(server)
    expect(await run()).toEqual({ plain: 'none', glob: ['mock'] })
  })

  test('vite build --watch: the rebuild reports the file kept as it is', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: orphanApp('vite'),
      entry: 'src/entry.ts',
      start: { importProtection: options('mock') },
      watchEdits: orphaned,
    })
    expect({
      uses: await uses(build),
      problems: problems(build.diagnostics).map(named),
    }).toEqual({
      uses: { plain: 'none', glob: ['MARK_SECRET'] },
      problems: [`warning ${denied}`],
    })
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

/** A user plugin that holds the client resolutions of `importer`'s imports after its transform until `until` is compiled. */
function holdImportsOf(importer: string, until: string): Plugin {
  let transformed = false
  let release!: () => void
  const compiled = new Promise<void>((resolve) => (release = resolve))
  return {
    name: 'test:hold-imports',
    enforce: 'pre',
    applyToEnvironment: (environment) => environment.name === 'client',
    async resolveId(_source, from) {
      if (transformed && from?.endsWith(importer)) {
        await compiled
      }
      return null
    },
    transform: {
      order: 'post',
      handler(_code, id) {
        if (id.endsWith(importer)) {
          transformed = true
        }
        if (id.endsWith(until)) {
          release()
        }
      },
    },
  }
}

// `allowImport`'s answer is registered at the importer's compile, not at the resolution.
test('vite build: the denied file compiled between the compile of a plain import allowImport allows and its resolution: both get the real module, with a warning', async () => {
  const outcome = await outcomeOf(() =>
    buildStart({
      bundler: 'vite',
      files: app({ bundler: 'vite', glob: 'generated', first: 'plain' }),
      entry: 'src/entry.ts',
      viteConfig: {
        plugins: [
          ...holdUntilCompiled(`/${denied}`, '/src/generated/reg.ts'),
          holdImportsOf('/src/generated/reg.ts', denied),
        ],
      },
      start: { importProtection: allowedPlain('mock') },
    }),
  )
  expect(outcome).toEqual({
    ...realForBoth,
    problems: [`warning ${denied}`],
  })
})

test('vite dev: the exempt importer compiled while allowImport answers about the denied file: both get the real module', async () => {
  let asked!: () => void
  const askedOnce = new Promise<void>((resolve) => (asked = resolve))
  let compiled!: () => void
  const compiledOnce = new Promise<void>((resolve) => (compiled = resolve))
  const plugin: Plugin = {
    name: 'test:exempt-importer-during-allow-import',
    applyToEnvironment: (environment) => environment.name === 'client',
    async load(id) {
      if (id.endsWith('/src/generated/reg.ts')) {
        await askedOnce
      }
      return null
    },
    transform: {
      order: 'post',
      handler(_code, id) {
        if (id.endsWith('/src/generated/reg.ts')) {
          compiled()
        }
      },
    },
  }
  const server = await startDevServer({
    browser: true,
    start: {
      importProtection: options('mock', {
        allowImport: async () => {
          asked()
          await compiledOnce
          return false
        },
      }),
    },
    files: {
      [denied]: deniedModule,
      'src/generated/reg.ts': plainImporter('generated'),
      'src/generated/glob.ts': patternImporter('vite', '../', false),
      'src/slow.ts': `export { viaPlain } from './generated/reg'\n`,
      'src/entry.ts': `import { viaGlob } from './generated/glob'
import { viaPlain } from './slow'
export { viaPlain, viaGlob }
;(globalThis as any).uses = { plain: viaPlain, glob: viaGlob }
`,
      'src/router.ts': `import './entry'
export const getRouter = () => undefined
`,
    },
    plugins: [{ ...plugin, enforce: 'pre' }],
  })
  const first = await runViteClient(server, '/src/router.ts', readScript)
  await server.idle()
  const after = await runViteClient(server, '/src/router.ts', readScript)
  expect({ first: first.result, after: after.result }).toEqual({
    first: { plain: 'MARK_SECRET', glob: ['MARK_SECRET'] },
    after: { plain: 'MARK_SECRET', glob: ['MARK_SECRET'] },
  })
})

describe('reports', () => {
  test('vite build: the file compiled as its mock for a pattern import, then needed as it is: the error names the pattern import', async () => {
    const files = app({
      bundler: 'vite',
      glob: 'generated',
      first: 'pattern',
    })
    let error: unknown
    try {
      await buildStart({
        bundler: 'vite',
        files,
        entry: 'src/entry.ts',
        viteConfig: {
          plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
        },
        start: { importProtection: options('error') },
      })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(StartBuildError)
    expectDiagnostic((error as StartBuildError).diagnostics, {
      severity: 'error',
      file: 'src/generated/glob.ts',
      position: diagnosticPosition(
        files['src/generated/glob.ts']!,
        'import.meta.glob',
      ),
    })
  })

  test.each(['vite', 'rsbuild'] as const)(
    '%s build: an exempt pattern importer alone gets the mock: the warning names its pattern import',
    async (bundler) => {
      const glob = patternImporter(bundler, '../', false)
      const build = await buildStart({
        bundler,
        files: {
          [denied]: deniedModule,
          'src/generated/glob.ts': glob,
          'src/entry.ts': `export { viaGlob } from './generated/glob'\n`,
        },
        entry: 'src/entry.ts',
        start: { importProtection: options('error') },
      })
      expectDiagnostic(build.diagnostics, {
        severity: 'warning',
        file: 'src/generated/glob.ts',
        position: diagnosticPosition(
          glob,
          bundler === 'vite'
            ? 'import.meta.glob'
            : 'import.meta.webpackContext',
        ),
      })
    },
  )
})
