/**
 * Import protection in a worker an app's Rspack plugin builds in a child
 * compiler of the client (SPEC J6): its imports follow `behavior` as the
 * client's own modules do, and what it reports is in the build's output.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  diagnosticPosition,
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { printedErrors } from './printed-warnings'
import { workerPluginOf } from './worker-plugin'
import type { WorkerPluginOptions } from './worker-plugin'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { StartBuild } from '../../build-harness'
import type { RsbuildPlugin } from '@rsbuild/core'

const secret = `export const secret = () => 'MARK_DB_SECRET'\n`
const usingWorker = `import { secret } from './db.server'
self.onmessage = () => {
  self.postMessage(secret())
}
`
const files = (worker = usingWorker) => ({
  'src/db.server.ts': secret,
  'src/worker.ts': worker,
  'src/entry.ts': `export const ready = true\n`,
})

const build = (
  importProtection: ImportProtectionOptions,
  options: {
    worker?: string
    files?: Record<string, string>
    plugin?: WorkerPluginOptions
    /** Rsbuild's persistent cache (`performance.buildCache`). */
    cache?: boolean
    builds?: number
    rsbuildPlugins?: Array<RsbuildPlugin>
  } = {},
) =>
  buildStart({
    bundler: 'rsbuild',
    files: { ...files(options.worker), ...options.files },
    entry: 'src/entry.ts',
    builds: options.builds,
    rsbuildConfig: {
      ...(options.cache && { performance: { buildCache: true } }),
      plugins: options.rsbuildPlugins,
      environments: {
        client: {
          tools: { rspack: { plugins: [workerPluginOf(options.plugin)] } },
        },
      },
    },
    start: { importProtection },
  })

const workerCode = (built: StartBuild) =>
  fs.readFileSync(path.join(built.client.outDir, 'worker.js'), 'utf8')

const importers = (root: string, violations: StartBuild['violations']) =>
  violations.map((v) => ({
    specifier: v.specifier,
    importer: path.relative(root, v.importer),
  }))

const atWorker = [{ specifier: './db.server', importer: 'src/worker.ts' }]

/** A worker with a Start compile error (a server function without its handler). */
const failingWorker = `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler()
self.onmessage = () => self.postMessage('ok')
`

/** What a build reports: its errors and warnings, failed or not. */
const outcomeOf = (built: Promise<StartBuild>) =>
  built.then(
    (one) => ({ failed: false, built: one as StartBuild | null, ...one }),
    (error: unknown) => {
      expect(error).toBeInstanceOf(StartBuildError)
      const failed = error as StartBuildError
      return {
        failed: true,
        built: null,
        root: failed.root,
        diagnostics: failed.diagnostics,
        violations: failed.violations,
      }
    },
  )

describe('Rsbuild build: a worker built by a plugin', () => {
  test('error, the worker uses a denied import: the build fails, the output names the import', async () => {
    const error = await build({ behavior: 'error' }).catch((e: unknown) => e)
    expect(error, 'the build fails').toBeInstanceOf(StartBuildError)
    const failed = error as StartBuildError
    const reported = findDiagnostics(failed.diagnostics, {
      severity: 'error',
      file: 'src/worker.ts',
      root: failed.root,
    })
    expect(reported).toHaveLength(1)
    expect(reported[0]!.text).toContain('Import: "./db.server"')
    expect(importers(failed.root, failed.violations)).toEqual(atWorker)
  })

  test('error, the worker never uses the denied import: it builds, nothing reported', async () => {
    const built = await build(
      { behavior: 'error' },
      {
        worker: `import { secret } from './db.server'
export const unused = () => secret()
self.onmessage = () => {
  self.postMessage('ok')
}
`,
      },
    )
    expect(workerCode(built)).not.toContain('MARK_DB_SECRET')
    expect(built.violations).toEqual([])
    expect(
      built.diagnostics.filter(({ text }) =>
        text.includes('import-protection'),
      ),
    ).toEqual([])
  })

  test('mock: it builds with the mock, the violation is a warning of the output', async () => {
    const built = await build({ behavior: 'mock' })
    expect(workerCode(built)).not.toContain('MARK_DB_SECRET')
    const reported = findDiagnostics(built.diagnostics, {
      severity: 'warning',
      file: 'src/worker.ts',
      root: built.root,
    })
    expect(reported).toHaveLength(1)
    expect(reported[0]!.text).toContain('Import: "./db.server"')
    expect(importers(built.root, built.violations)).toEqual(atWorker)
  })

  test('allowImport answering true: the worker gets the real export, no violation', async () => {
    const asked: Array<string> = []
    const built = await build({
      behavior: 'mock',
      allowImport: (info) => {
        asked.push(info.specifier)
        return true
      },
    })
    expect(workerCode(built)).toContain('MARK_DB_SECRET')
    expect(asked).toEqual(['./db.server'])
    expect(built.violations).toEqual([])
  })

  test('mock, a pattern import in the worker reaching a denied file: it builds, the violation is a warning naming the file', async () => {
    const built = await buildStart({
      bundler: 'rsbuild',
      files: {
        'src/server/db.server.ts': secret,
        'src/worker.ts': `const modules = import.meta.webpackContext('./server', { regExp: /\\.ts$/ })
self.onmessage = () => {
  self.postMessage(modules.keys().map((key) => modules(key).secret()))
}
`,
        'src/entry.ts': `export const ready = true\n`,
      },
      entry: 'src/entry.ts',
      rsbuildConfig: {
        environments: {
          client: { tools: { rspack: { plugins: [workerPluginOf()] } } },
        },
      },
      start: { importProtection: { behavior: 'mock' } },
    })
    expect(workerCode(built)).not.toContain('MARK_DB_SECRET')
    expect(
      findDiagnostics(built.diagnostics, {
        severity: 'warning',
        file: 'src/server/db.server.ts',
        root: built.root,
      }),
    ).toHaveLength(1)
    expect(
      built.violations.map((v) => path.relative(built.root, v.importer)),
    ).toEqual([path.join('src', 'server', 'db.server.ts')])
  })

  test('error, the worker aborted before it emits, the plugin going on: it builds, nothing reported', async () => {
    const built = await build(
      { behavior: 'error' },
      { plugin: { aborted: true } },
    )
    expect(fs.existsSync(path.join(built.client.outDir, 'worker.js'))).toBe(
      false,
    )
    expect(built.violations).toEqual([])
    expectNoDiagnostic(built.diagnostics, {
      file: 'src/worker.ts',
      root: built.root,
    })
  })

  test.each(['error', 'mock'] as const)(
    'persistent cache, allowImport answering true then false (%s): the second build ships no real export and reports the import',
    async (behavior) => {
      let answer = true
      const asked: Array<string> = []
      const cold = await build(
        {
          behavior,
          allowImport: (info) => {
            asked.push(info.specifier)
            return answer
          },
        },
        { cache: true },
      )
      expect(workerCode(cold)).toContain('MARK_DB_SECRET')
      answer = false
      asked.length = 0
      const warm = await outcomeOf(cold.rebuild())
      expect(asked).toEqual(['./db.server'])
      expect(warm.failed, 'the build fails').toBe(behavior === 'error')
      if (warm.built) {
        expect(workerCode(warm.built)).not.toContain('MARK_DB_SECRET')
      }
      expect(
        findDiagnostics(warm.diagnostics, {
          severity: behavior === 'error' ? 'error' : 'warning',
          file: 'src/worker.ts',
          root: warm.root,
        }),
      ).toHaveLength(1)
      expect(importers(warm.root, warm.violations)).toEqual(atWorker)
    },
  )

  test.each(['error', 'mock'] as const)(
    'persistent cache, a second build (%s): it reports the import as the first',
    async (behavior) => {
      const warm = await outcomeOf(
        build({ behavior }, { cache: true, builds: 2 }),
      )
      expect(warm.failed, 'the build fails').toBe(behavior === 'error')
      if (warm.built) {
        expect(workerCode(warm.built)).not.toContain('MARK_DB_SECRET')
      }
      expect(
        findDiagnostics(warm.diagnostics, {
          severity: behavior === 'error' ? 'error' : 'warning',
          file: 'src/worker.ts',
          root: warm.root,
        }),
      ).toHaveLength(1)
      expect(importers(warm.root, warm.violations)).toEqual(atWorker)
    },
  )

  test('persistent cache, two workers built one after the other import a module importing the denied file, allowImport answering true then false (mock): neither ships the real export', async () => {
    const shared = `import { secret } from './db.server'
export const read = () => secret()
`
    const worker = (name: string) => `import { read } from './shared'
self.onmessage = () => self.postMessage('${name}' + read())
`
    const workers = ['worker-a', 'worker-b']
    const code = (built: StartBuild) =>
      workers.map((name) =>
        fs.readFileSync(path.join(built.client.outDir, `${name}.js`), 'utf8'),
      )
    let answer = true
    const asked: Array<string> = []
    const cold = await build(
      {
        behavior: 'mock',
        allowImport: (info) => {
          asked.push(info.specifier)
          return answer
        },
      },
      {
        files: {
          'src/shared.ts': shared,
          'src/worker-a.ts': worker('a'),
          'src/worker-b.ts': worker('b'),
        },
        plugin: {
          name: 'worker-a',
          entry: './src/worker-a.ts',
          then: ['worker-b'],
        },
        cache: true,
      },
    )
    expect(code(cold).map((one) => one.includes('MARK_DB_SECRET'))).toEqual([
      true,
      true,
    ])
    answer = false
    asked.length = 0
    const warm = await cold.rebuild()
    expect(code(warm).map((one) => one.includes('MARK_DB_SECRET'))).toEqual([
      false,
      false,
    ])
    expect(asked).toEqual(['./db.server'])
    // (one per worker, each with its trace, as without the cache)
    expect(
      findDiagnostics(warm.diagnostics, {
        severity: 'warning',
        file: 'src/shared.ts',
        root: warm.root,
      }).map(({ text }) => /\d\. src\/(worker-\w)\.ts/.exec(text)?.[1]),
    ).toEqual(workers)
    expect(importers(warm.root, warm.violations)).toEqual([
      { specifier: './db.server', importer: 'src/shared.ts' },
    ])
  })

  test('a module the client and a worker built once the client is done both import, allowImport answering true: asked once', async () => {
    const asked: Array<string> = []
    const shared = `import { secret } from './db.server'
export const read = () => secret()
`
    const built = await build(
      {
        behavior: 'error',
        allowImport: (info) => {
          asked.push(info.specifier)
          return true
        },
      },
      {
        files: {
          'src/shared.ts': shared,
          'src/entry.ts': `import { read } from './shared'
export const ready = read()
`,
        },
        worker: `import { read } from './shared'
self.onmessage = () => self.postMessage(read())
`,
        plugin: { at: 'done', doneStage: 1000 },
      },
    )
    expect(asked).toEqual(['./db.server'])
    expect(built.violations).toEqual([])
  })

  // (a plugin that rewords the error prints its own text instead)
  test.each([
    ['hands nothing over', { handOver: false }, true],
    ['hands its errors over', { handOver: 'as they are' }, true],
    [
      'hands its errors over reworded, in a tap of the child',
      { handOver: 'reworded', handOverAt: 'afterSeal' },
      false,
    ],
  ] as const)(
    'a compile error in the worker, the plugin %s: the plugin sees the worker fail, the output prints the error once',
    async (_, handOver, located) => {
      const failed: Array<boolean> = []
      const printed = printedErrors()
      const outcome = await outcomeOf(
        build(
          {},
          {
            worker: failingWorker,
            plugin: { ...handOver, onChildDone: (one) => failed.push(one) },
            rsbuildPlugins: [printed.plugin],
          },
        ),
      )
      expect(outcome.failed, 'the build fails').toBe(true)
      expect(failed).toEqual([true])
      const errors = printed.reports.flat()
      expect(errors).toHaveLength(1)
      expect(
        findDiagnostics(errors, {
          severity: 'error',
          file: 'src/worker.ts',
          root: outcome.root,
          position: diagnosticPosition(failingWorker, 'createServerFn()'),
        }),
      ).toHaveLength(located ? 1 : 0)
    },
  )

  test('one compile error in two files of the worker, the plugin handing nothing over: the output prints it at each file', async () => {
    const failing = `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler()
`
    const printed = printedErrors()
    const outcome = await outcomeOf(
      build(
        {},
        {
          files: { 'src/a.ts': failing, 'src/b.ts': failing },
          worker: `import { fn as a } from './a'
import { fn as b } from './b'
self.onmessage = () => self.postMessage([a, b])
`,
          rsbuildPlugins: [printed.plugin],
        },
      ),
    )
    expect(outcome.failed, 'the build fails').toBe(true)
    const errors = printed.reports.flat()
    for (const file of ['src/a.ts', 'src/b.ts']) {
      expect(
        findDiagnostics(errors, {
          severity: 'error',
          file,
          root: outcome.root,
          position: diagnosticPosition(failing, 'createServerFn()'),
        }),
        file,
      ).toHaveLength(1)
    }
    expect(errors).toHaveLength(2)
  })

  // (a child run in `done` emits nothing: the compilation emitted already)
  test.each(['mock', 'error'] as const)(
    'a worker built once the client compiler is done (%s): the output reports the violation',
    async (behavior) => {
      const outcome = await build(
        { behavior },
        { plugin: { at: 'done' } },
      ).then(
        (built) => ({
          failed: false,
          root: built.root,
          reported: findDiagnostics(built.diagnostics, {
            severity: 'warning',
            file: 'src/worker.ts',
            root: built.root,
          }).map(({ text }) => text),
          violations: built.violations,
        }),
        (error: unknown) => {
          expect(error).toBeInstanceOf(StartBuildError)
          const failed = error as StartBuildError
          return {
            failed: true,
            root: failed.root,
            reported: failed.errors,
            violations: failed.violations,
          }
        },
      )
      expect(outcome.failed, 'the build fails').toBe(behavior === 'error')
      expect(
        outcome.reported.filter((text) =>
          text.includes('Import: "./db.server"'),
        ),
      ).toHaveLength(1)
      expect(importers(outcome.root, outcome.violations)).toEqual(atWorker)
    },
  )
})

describe('Rsbuild dev: a worker built by a plugin', () => {
  const dev = (
    importProtection: ImportProtectionOptions,
    options: {
      files?: Record<string, string>
      plugin?: WorkerPluginOptions
    } = {},
  ) =>
    startRsbuildStartDevServer({
      config: {
        tools: { htmlPlugin: false },
        environments: {
          client: {
            tools: { rspack: { plugins: [workerPluginOf(options.plugin)] } },
          },
        },
      },
      start: { importProtection },
      files: options.files ?? files(),
    })

  test('mock (the default): the worker is served the mock, the warning is printed', async () => {
    const server = await dev({})
    const code = (await server.outputs('client'))['worker.js']
    expect(code).toBeDefined()
    expect(code).not.toContain('MARK_DB_SECRET')
    expect(server.errors).toEqual([])
    expect(
      findDiagnostics(server.diagnostics, {
        severity: 'warning',
        file: 'src/worker.ts',
        root: server.root,
      }),
    ).toHaveLength(1)
  })

  test('error: the error is printed', async () => {
    const server = await dev({ behavior: 'error' })
    expect(
      findDiagnostics(server.diagnostics, {
        severity: 'error',
        file: 'src/worker.ts',
        root: server.root,
      }),
    ).toHaveLength(1)
  })
  test.each(['mock', 'error'] as const)(
    'a worker built once the client compiler is done, a pattern import reaching a denied file (%s): the violation is printed',
    async (behavior) => {
      const server = await dev(
        { behavior },
        {
          files: {
            'src/server/db.server.ts': secret,
            'src/worker.ts': `const modules = import.meta.webpackContext('./server', { regExp: /\\.ts$/ })
self.onmessage = () => {
  self.postMessage(modules.keys().map((key) => modules(key).secret()))
}
`,
            'src/entry.ts': `export const ready = true\n`,
          },
          plugin: { at: 'done' },
        },
      )
      expect(
        findDiagnostics(server.diagnostics, {
          severity: behavior === 'error' ? 'error' : 'warning',
          file: 'src/server/db.server.ts',
          root: server.root,
        }),
      ).toHaveLength(1)
    },
  )
})
