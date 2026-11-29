/**
 * A dev server reports a violation at the import's position and none of the
 * plugin's own code, and the negative pattern a glob's report suggests leaves
 * the denied file out.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  expectDiagnostic,
  expectNoDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  problemsNaming,
  violationRecorder,
} from '../../importProtection/start-apps'
import {
  runInClient,
  runRsbuildClient,
  runViteClient,
  startBrowserRsbuildDevServer,
  startBrowserRsbuildStartDevServer,
  startBrowserStartDevServer,
} from './client-pages'
import type { RsbuildPlugin } from '@rsbuild/core'

/** Each compilation error and warning's location, as Rsbuild prints `File: <moduleName>:<loc>`. */
function recordLocations() {
  const seen: Array<{
    severity: string
    moduleName?: string
    loc?: string
    message: string
  }> = []
  const plugin: RsbuildPlugin = {
    name: 'test:diagnostic-locations',
    setup(api) {
      api.onAfterEnvironmentCompile(({ stats }) => {
        const json = stats?.toJson({ all: false, errors: true, warnings: true })
        for (const severity of ['error', 'warning'] as const) {
          for (const entry of json?.[`${severity}s`] ?? []) {
            seen.push({
              severity,
              moduleName: entry.moduleName,
              loc: entry.loc,
              message: entry.message,
            })
          }
        }
      })
    },
  }
  return { plugin, seen }
}
const pluginDist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../dist',
)
const compileTimeout = 60_000

const denied = {
  'src/lib/db.server.ts': `export const db = () => 'MARK_DB'\n`,
}

describe('rsbuild dev, behavior error', () => {
  test("the importer's failure names the import's position and none of the plugin's own files", async () => {
    const recorder = violationRecorder({ behavior: 'error' })
    const { plugin, seen } = recordLocations()
    const server = await startBrowserRsbuildDevServer({
      compileTimeout,
      importProtection: recorder.importProtection,
      config: { plugins: [plugin] },
      files: {
        ...denied,
        'src/entry.ts': `export const one = 1
import { db } from './lib/db.server'
console.log(db())
`,
      },
    })
    await expect(runRsbuildClient(server)).rejects.toThrow(
      '[import-protection] Import denied',
    )
    const reported = { file: 'src/entry.ts', root: server.root }
    expectDiagnostic(server.diagnostics, {
      ...reported,
      severity: 'error',
      position: { line: 2, column: 20 },
    })
    expectNoDiagnostic(
      server.diagnostics.filter(({ text }) => text.includes(pluginDist)),
      reported,
    )
    expect(
      seen
        .filter(
          (e) =>
            e.moduleName?.replace(/^\.\//, '') === 'src/entry.ts' &&
            e.message.includes('[import-protection]'),
        )
        .map(({ severity, loc }) => ({ severity, loc })),
    ).toContainEqual({ severity: 'error', loc: '2:20' })
  })
})

const globbing = {
  ...denied,
  'src/lib/util.ts': `export const util = () => 'util'\n`,
  'src/entry.ts': `const modules = import.meta.glob(['./lib/*.ts', '!./lib/db.server.ts'], { eager: true })
;(globalThis as any).read = () => Object.keys(modules)
`,
  'src/router.ts': `import './entry'\nexport const getRouter = () => undefined\n`,
}

describe.each([
  {
    host: 'vite dev',
    run: async () => {
      const recorder = violationRecorder()
      const server = await startBrowserStartDevServer({
        start: { importProtection: recorder.importProtection },
        files: globbing,
      })
      const { result } = await runViteClient(
        server,
        '/src/entry.ts',
        'return globalThis.read()',
      )
      await server.idle()
      return { server, recorder, result }
    },
  },
  {
    host: 'rsbuild dev',
    run: async () => {
      const recorder = violationRecorder()
      const server = await startBrowserRsbuildStartDevServer({
        compileTimeout,
        hmr: false,
        files: globbing,
        start: { importProtection: recorder.importProtection },
      })
      const ran = await runInClient(server, 'return globalThis.read()')
      return {
        server,
        recorder,
        result: 'result' in ran ? ran.result : ran.error,
      }
    },
  },
])('$host', ({ run }) => {
  test('a negative pattern naming the denied file leaves it out: nothing is reported, and the page runs without it', async () => {
    const { server, recorder, result } = await run()
    expect(result).toEqual(['./lib/util.ts'])
    expect(recorder.violations).toEqual([])
    expect(problemsNaming(server, ['src/lib/db.server.ts'])).toEqual([])
  })
})
