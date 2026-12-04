// An Rsbuild build with one file in the client and in a worker's child
// compilation: a build on the persistent cache serves and warns as the clean one.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { callByIdExports, callByIdPrelude } from '../../build-harness'
import { buildStart } from '../../build-start'
import { workerPluginOf } from './worker-plugin'

const files = {
  // A middleware factory whose parameter only server code reads: a warning
  'src/fns.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(() => 'MARK_GREET')
export const requireRole = (role: string) =>
  createMiddleware().server(async ({ next }) => {
    if (role === 'none') {
      throw new Error('no')
    }
    return next()
  })
`,
  'src/worker-role.ts': `import { createMiddleware } from '@tanstack/react-start'
export const workerRole = (workerSecret: string) =>
  createMiddleware().server(async ({ next }) => {
    if (workerSecret === 'none') {
      throw new Error('no')
    }
    return next()
  })
`,
  'src/worker.ts': `import { greet } from './fns'
import { workerRole } from './worker-role'
void workerRole
self.onmessage = () => {
  self.postMessage(greet.url)
}
`,
  'src/entry.ts': `export { greet, requireRole } from './fns'\n`,
  'src/ssr-entry.ts': callByIdExports,
}

describe('rsbuild build: one file in the client and in a worker', () => {
  test.for(['make', 'done'] as const)(
    'the worker built at %s: a build on the cache is the clean build',
    async (at) => {
      const outcome = async (cached: boolean) => {
        const build = await buildStart({
          bundler: 'rsbuild',
          files,
          entry: { client: 'src/entry.ts', ssr: 'src/ssr-entry.ts' },
          builds: cached ? 2 : 1,
          rsbuildConfig: {
            ...(cached && { performance: { buildCache: true } }),
            environments: {
              client: {
                tools: {
                  rspack: {
                    plugins: [workerPluginOf({ at, handOver: 'as they are' })],
                  },
                },
              },
            },
          },
        })
        const url = (await build.client.run(`return entry.greet.url`))
          .result as string
        const { result } = await build.ssr.run(
          `${callByIdPrelude}return await callById(serverFnId(${JSON.stringify(url)}))`,
        )
        // A child compilation run once the compiler is done emits nothing
        const workerFile = path.join(build.client.outDir, 'worker.js')
        return {
          call: result,
          workerCalls: fs.existsSync(workerFile)
            ? fs
                .readFileSync(workerFile, 'utf8')
                .includes(url.split('/').pop()!)
            : null,
          warnings: findDiagnostics(build.diagnostics, {
            severity: 'warning',
            file: 'src/fns.ts',
          }).length,
          // The child's warning may name no file: found by its parameter
          workerWarnings: findDiagnostics(build.diagnostics, {
            severity: 'warning',
          }).filter((d) => d.text.includes('`workerSecret`')).length,
        }
      }
      const clean = await outcome(false)
      expect(clean).toMatchObject({
        call: 'MARK_GREET',
        workerCalls: at === 'make' ? true : null,
      })
      expect(clean.warnings).toBeGreaterThan(0)
      expect(clean.workerWarnings).toBeGreaterThan(0)
      expect(await outcome(true)).toEqual(clean)
    },
  )
})
