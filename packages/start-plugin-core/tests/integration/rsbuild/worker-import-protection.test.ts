/**
 * Import protection in a worker an app's Rspack plugin builds in a child
 * compiler of the client (SPEC J6): its imports follow `behavior` as the
 * client's own modules do, and what it reports is in the build's output.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { workerPluginOf } from './worker-plugin'
import type { WorkerPluginOptions } from './worker-plugin'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { StartBuild } from '../../build-harness'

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
  options: { worker?: string; plugin?: WorkerPluginOptions } = {},
) =>
  buildStart({
    bundler: 'rsbuild',
    files: files(options.worker),
    entry: 'src/entry.ts',
    rsbuildConfig: {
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
  const dev = (importProtection: ImportProtectionOptions) =>
    startRsbuildStartDevServer({
      config: {
        tools: { htmlPlugin: false },
        environments: {
          client: { tools: { rspack: { plugins: [workerPluginOf()] } } },
        },
      },
      start: { importProtection },
      files: files(),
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
})
