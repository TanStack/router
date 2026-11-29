/**
 * A denied file compiled under its own id is one module, real or mocked for
 * every importer: real when an exempt importer imports it, whatever the
 * compile order or cache (R142). When one importer needs it as it is and a
 * checked one reaches the file itself, the build fails naming both (R147).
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
import { violationRecorder } from '../../importProtection/start-apps'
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
  holdUntilCompiled,
  named,
  options,
  outcomeOf,
  readScript,
  realForBoth,
  uses,
} from './served-verdict-app'
import { importersIn, settledAcrossTurn } from './hosts'
import type { StartBuild } from '../../build-harness'
import type { Plugin } from 'vite'

const patternCall = (bundler: 'vite' | 'rsbuild') =>
  bundler === 'vite' ? 'import.meta.glob' : 'import.meta.webpackContext'

/** A failed build whose errors name the denied file, `needer` and the `checked` importer. */
async function expectConflict(
  build: () => Promise<StartBuild>,
  needer: string,
  checked: { file: string; source: string; at: string | null },
) {
  const error = await build().then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(StartBuildError)
  const { diagnostics } = error as StartBuildError
  expectDiagnostic(diagnostics, { severity: 'error', file: denied })
  expectDiagnostic(diagnostics, { severity: 'error', file: needer })
  expectDiagnostic(diagnostics, {
    severity: 'error',
    file: checked.file,
    ...(checked.at !== null && {
      position: diagnosticPosition(checked.source, checked.at),
    }),
  })
}

describe.each(['vite', 'rsbuild'] as const)('%s build, R147', (bundler) => {
  test.each([
    ...(['mock', 'error'] as const).map(
      (behavior) =>
        [
          `an exempt plain importer and a checked pattern importer: the build fails, naming both (${behavior})`,
          'plain',
          options(behavior),
        ] as const,
    ),
    [
      'a plain import allowImport allows and a checked pattern importer: the build fails, naming both',
      'pattern',
      allowedPlain('error'),
    ] as const,
  ])('%s', async (_, first, importProtection) => {
    const files = app({ bundler, glob: 'src', first })
    await expectConflict(
      () =>
        buildStart({
          bundler,
          files,
          entry: 'src/entry.ts',
          start: { importProtection },
        }),
      'src/generated/reg.ts',
      {
        file: 'src/glob.ts',
        source: files['src/glob.ts']!,
        at: patternCall(bundler),
      },
    )
  })

  test('the denied file left out of the pattern: the build passes, the exempt importer gets the real module', async () => {
    const files = app({ bundler, glob: 'src', first: 'plain' })
    files['src/glob.ts'] =
      bundler === 'vite'
        ? files['src/glob.ts']!.replace(
            `import.meta.glob('./lib/*.server.ts'`,
            `import.meta.glob(['./lib/*.server.ts', '!./lib/db.server.ts']`,
          )
        : files['src/glob.ts']!.replace(
            String.raw`regExp: /\.server\.ts$/`,
            String.raw`regExp: /(?<!\/db)\.server\.ts$/`,
          )
    expect(
      await outcomeOf(() =>
        buildStart({
          bundler,
          files,
          entry: 'src/entry.ts',
          start: { importProtection: options('error') },
        }),
      ),
    ).toEqual({
      ...realForBoth,
      uses: { plain: 'MARK_SECRET', glob: [] },
    })
  })
})

test('vite build: an exempt plain importer and a checked module a plugin adds an import to: the build fails, naming both', async () => {
  const files = {
    ...app({ bundler: 'vite', glob: 'src', first: 'plain' }),
    'src/glob.ts': `export const viaGlob = async () => [(globalThis as any).added]\n`,
  }
  const addImport: Plugin = {
    name: 'test:add-import',
    enforce: 'post',
    applyToEnvironment: (environment) => environment.name === 'client',
    transform(code, id) {
      if (id.endsWith('/src/glob.ts')) {
        return {
          code: `import { secret } from './lib/db.server'\nglobalThis.added = secret\n${code}`,
          map: null,
        }
      }
      return null
    },
  }
  await expectConflict(
    () =>
      buildStart({
        bundler: 'vite',
        files,
        entry: 'src/entry.ts',
        viteConfig: { plugins: [addImport] },
        start: { importProtection: options('error') },
      }),
    'src/generated/reg.ts',
    { file: 'src/glob.ts', source: files['src/glob.ts'], at: null },
  )
})

describe('rsbuild build', () => {
  test.for(['plain', 'pattern'] as const)(
    'two exempt importers, the %s one first: both get the real module, nothing reported',
    async (first) => {
      expect(
        await outcomeOf(() =>
          buildStart({
            bundler: 'rsbuild',
            files: app({ bundler: 'rsbuild', glob: 'generated', first }),
            entry: 'src/entry.ts',
            start: { importProtection: options('error') },
          }),
        ),
      ).toEqual(realForBoth)
    },
  )

  test('a persistent cache: the exempt import removed between builds, the exempt pattern importer gets the mock, with a warning', async () => {
    const cold = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig: { performance: { buildCache: true } },
      files: app({ bundler: 'rsbuild', glob: 'generated', first: 'plain' }),
      entry: 'src/entry.ts',
      start: { importProtection: options('mock') },
    })
    expect((await uses(cold)).glob).toEqual(['MARK_SECRET'])
    const warm = await cold.rebuild({
      'src/generated/reg.ts': `export const viaPlain = () => 'none'\n`,
    })
    expect({
      glob: (await uses(warm)).glob,
      problems: problems(warm.diagnostics).map(named),
      where: warm.client.where('MARK_SECRET'),
    }).toEqual({
      glob: ['mock'],
      problems: [`warning ${denied}`],
      where: 'nowhere',
    })
  })
})

describe('vite build', () => {
  // A Vite build cannot compile the file again once it served the mock.
  test.for([
    {
      name: 'two exempt importers, the plain one compiled after the denied file: the error build fails, naming the file',
      importProtection: options('error'),
    },
    {
      name: 'an exempt pattern importer, then a plain import allowImport allows: the error build fails, naming the file',
      importProtection: allowedPlain('error'),
    },
  ])('$name', async ({ importProtection }) => {
    const outcome = await outcomeOf(() =>
      buildStart({
        bundler: 'vite',
        files: app({ bundler: 'vite', glob: 'generated', first: 'pattern' }),
        entry: 'src/entry.ts',
        viteConfig: {
          plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
        },
        start: { importProtection },
      }),
    )
    expect(outcome).toMatchObject({
      failed: true,
      errors: [expect.stringContaining(denied)],
    })
  })

  test('two exempt importers, the plain one compiled first: the error build fails, naming the file, the importer that needs it and the pattern import', async () => {
    const files = app({
      bundler: 'vite',
      glob: 'generated',
      first: 'pattern',
    })
    await expectConflict(
      () =>
        buildStart({
          bundler: 'vite',
          files,
          entry: 'src/entry.ts',
          viteConfig: {
            plugins: holdUntilCompiled(`/${denied}`, '/src/generated/reg.ts'),
          },
          start: { importProtection: options('error') },
        }),
      'src/generated/reg.ts',
      {
        file: 'src/generated/glob.ts',
        source: files['src/generated/glob.ts']!,
        at: 'import.meta.glob',
      },
    )
  })

  test('two exempt importers, the plain one compiled after the denied file: the mock build warns, naming the file', async () => {
    expect(
      await outcomeOf(() =>
        buildStart({
          bundler: 'vite',
          files: app({
            bundler: 'vite',
            glob: 'generated',
            first: 'pattern',
          }),
          entry: 'src/entry.ts',
          viteConfig: {
            plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
          },
          start: { importProtection: options('mock') },
        }),
      ),
    ).toEqual({
      failed: false,
      uses: { plain: 'mock', glob: ['mock'] },
      reported: [],
      problems: [`warning ${denied}`],
    })
  })

  test('vite build --watch: the exempt import removed, the denied file compiled before its importer: served as it is and reported', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: app({ bundler: 'vite', glob: 'src', first: 'pattern' }),
      entry: 'src/entry.ts',
      viteConfig: {
        plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
      },
      start: { importProtection: options('mock') },
      watchEdits: {
        'src/generated/reg.ts': `export const viaPlain = () => 'none'\n`,
      },
    })
    expect({
      first: problems(build.firstBuild).map(named),
      uses: await uses(build),
      problems: problems(build.diagnostics).map(named),
    }).toEqual({
      first: [`error ${denied}`],
      uses: { plain: 'none', glob: ['MARK_SECRET'] },
      problems: [`warning ${denied}`],
    })
  })

  test('vite build --watch: the denied file served as it is, a later save: the checked pattern importer gets the mock', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: app({ bundler: 'vite', glob: 'src', first: 'pattern' }),
      entry: 'src/entry.ts',
      viteConfig: {
        plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
      },
      start: { importProtection: options('mock') },
      watchEdits: [
        {
          edits: {
            'src/generated/reg.ts': `export const viaPlain = () => 'none'\n`,
          },
        },
        { edits: { 'src/a.ts': `export { viaPlain } from './b'\n\n` } },
      ],
    })
    expect({
      uses: await uses(build),
      reported: importersIn(build, 'client'),
      where: build.client.where('MARK_SECRET'),
    }).toEqual({
      uses: { plain: 'none', glob: ['mock'] },
      reported: ['src/glob.ts'],
      where: 'nowhere',
    })
  })
})

test('vite dev: two exempt importers, the plain one compiled after the denied file: both get the real module', async () => {
  const server = await startDevServer({
    browser: true,
    start: { importProtection: options('mock') },
    files: app({ bundler: 'vite', glob: 'generated', first: 'pattern' }),
    plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
  })
  await runViteClient(server, '/src/router.ts', readScript)
  await server.idle()
  const after = await runViteClient(server, '/src/router.ts', readScript)
  expect(after.result).toEqual({
    plain: 'MARK_SECRET',
    glob: ['MARK_SECRET'],
  })
})

test('vite dev: a checked pattern importer, then a plain import allowImport allows: an error naming both, both get the real module', async () => {
  const server = await startDevServer({
    browser: true,
    start: { importProtection: allowedPlain('mock') },
    files: app({ bundler: 'vite', glob: 'src', first: 'pattern' }),
    plugins: holdUntilCompiled('/src/generated/reg.ts', denied),
  })
  await runViteClient(server, '/src/router.ts', readScript)
  await server.idle()
  const after = await runViteClient(server, '/src/router.ts', readScript)
  expect(after.result).toEqual({
    plain: 'MARK_SECRET',
    glob: ['MARK_SECRET'],
  })
  expectDiagnostic(server.diagnostics, {
    severity: 'error',
    file: 'src/generated/reg.ts',
  })
  expectDiagnostic(server.diagnostics, {
    severity: 'error',
    file: 'src/glob.ts',
  })
})

describe('dev: the exempt import removed by an edit', () => {
  const removed = {
    'src/generated/reg.ts': `export const viaPlain = () => 'none'\n`,
  }

  test('vite dev: the checked pattern importer gets the mock', async () => {
    const recorder = violationRecorder(options('mock'))
    const server = await startDevServer({
      browser: true,
      start: { importProtection: recorder.importProtection },
      files: app({
        bundler: 'vite',
        glob: 'src',
        first: 'plain',
        lazy: true,
      }),
    })
    const before = await runViteClient(server, '/src/router.ts', readScript)
    expect(before.result).toEqual({
      plain: 'MARK_SECRET',
      glob: ['MARK_SECRET'],
    })
    await server.edit(removed)
    await server.idle()
    const after = await runViteClient(server, '/src/router.ts', readScript)
    expect(after.result).toEqual({ plain: 'none', glob: ['mock'] })
  })

  test('rsbuild dev: the checked pattern importer gets the mock', async () => {
    const recorder = violationRecorder(options('mock'))
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      browser: true,
      hmr: false,
      files: app({
        bundler: 'rsbuild',
        glob: 'src',
        first: 'plain',
        lazy: true,
      }),
      start: { importProtection: recorder.importProtection },
    })
    const run = async () =>
      (
        (await captureDiagnostics(() => runInClient(server, readScript)))
          .result as {
          result: unknown
        }
      ).result
    expect(await run()).toEqual({
      plain: 'MARK_SECRET',
      glob: ['MARK_SECRET'],
    })
    await settledAcrossTurn(server)
    await server.edit(removed)
    await settledAcrossTurn(server)
    expect(await run()).toEqual({ plain: 'none', glob: ['mock'] })
  })
})
