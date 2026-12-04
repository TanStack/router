/**
 * Rsbuild (RSC off): every compilation settles the modules it builds, a child
 * compilation's included, with modules that enter it late (SPEC J6.7). A
 * child compiler's exempt `r.ts` reaches denied `w.client.ts` only through a
 * checked context, so the build (`error`) fails with the context's violation,
 * reported into the run that ran it.
 */
import { describe, expect, test } from 'vitest'
import { StartBuildError } from '../../build-harness'
import { buildStart } from '../../build-start'
import {
  reportedErrors,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import {
  violationRecorder,
  violationsOf,
} from '../../importProtection/start-apps'
import { documentRoot, mocked, routerModule } from './hosts'
import type { Recorded } from '../../importProtection/start-apps'

const app = {
  'src/router.ts': routerModule,
  'src/routes/__root.tsx': documentRoot,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
}

const settlementErrors = (texts: ReadonlyArray<string>) =>
  texts.filter((text) =>
    /Reached by checked importers|did not settle|could not settle/.test(text),
  )

const traces = (recorded: Recorded) =>
  [
    ...new Set(
      violationsOf(recorded).map(({ trace }) =>
        JSON.stringify(trace.map(({ at }) => at)),
      ),
    ),
  ].map((trace) => JSON.parse(trace) as Array<string>)

const importProtection = {
  behavior: 'error' as const,
  mockAccess: 'off' as const,
  exclude: ['**/r.ts'],
}

describe('a child compilation settles the modules it builds', () => {
  const route = (
    caption: string,
  ) => `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main>${caption}</main>
}
`
  // A route edit: an edit of a file only a failed child read starts no dev compilation.
  const edited = { 'src/routes/index.tsx': route('edited') }
  const childFiles = (dropped: boolean) => ({
    ...app,
    'src/routes/index.tsx': route('home'),
    'src/r.ts': `import { read } from './pattern'
${dropped ? "if (false) import('./w.client')\n" : ''};(globalThis as any).readHeld = () => String(read())
export {}
`,
    'src/pattern.ts': `const files = import.meta.webpackContext('./', {
  recursive: false,
  regExp: /^\\.\\/w\\.client\\.ts$/,
})
export const read = () => files('./w.client.ts').value()
`,
    'src/w.client.ts': `export const value = () => 'CHILD_BODY'\n`,
  })

  type When = 'make' | 'finishMake'

  /** A plugin running a child compiler of `r.ts` at `when`. */
  const environments = (when: When) => ({
    ssr: {
      tools: {
        rspack: (config: any) => {
          config.plugins.push({
            apply(compiler: any) {
              const run = (compilation: any) => {
                if (compilation.compiler !== compiler) {
                  return Promise.resolve()
                }
                const child = compilation.createChildCompiler(
                  'held-child',
                  { filename: 'held-child.js' },
                  [
                    new compiler.rspack.EntryPlugin(
                      compiler.context,
                      './src/r.ts',
                      { name: 'child' },
                    ),
                  ],
                )
                return new Promise<void>((resolve, reject) => {
                  child.runAsChild((error: unknown) =>
                    error ? reject(error) : resolve(),
                  )
                })
              }
              if (when === 'make') {
                compiler.hooks.make.tapPromise('test:child', run)
              } else {
                compiler.hooks.finishMake.tapPromise(
                  { name: 'test:child', stage: -60 },
                  run,
                )
              }
            },
          })
        },
      },
    },
  })

  async function failure(build: Promise<unknown>) {
    const error = await build.catch((e: unknown) => e)
    expect(error, 'the build fails').toBeInstanceOf(StartBuildError)
    const failed = error as StartBuildError
    return {
      errors: settlementErrors([
        ...failed.errors,
        ...failed.diagnostics.map(({ text }) => text),
      ]),
      reported: mocked(failed),
      context: failed.errors.some((text) => text.includes('src/w.client.ts')),
      traces: traces(failed),
    }
  }

  const expected = {
    errors: [],
    reported: ['src/w.client.ts'],
    context: true,
    traces: [['src/r.ts:1:22', 'src/pattern.ts', 'src/w.client.ts']],
  }

  test.each<{ when: When; dropped: boolean }>([
    { when: 'make', dropped: true },
    { when: 'finishMake', dropped: true },
    { when: 'make', dropped: false },
  ])(
    'Rsbuild build, the child run in $when, dropped import $dropped: the build fails with the context',
    async ({ when, dropped }) => {
      expect(
        await failure(
          buildStart({
            bundler: 'rsbuild',
            files: childFiles(dropped),
            entry: 'src/entry.ts',
            rsbuildConfig: { environments: environments(when) } as never,
            start: { importProtection } as never,
          }),
        ),
      ).toEqual(expected)
    },
  )

  test('rsbuild build --watch, an edit of the route: the rebuild fails with the context', async () => {
    expect(
      await failure(
        buildStart({
          bundler: 'rsbuild',
          files: childFiles(true),
          entry: 'src/entry.ts',
          rsbuildConfig: { environments: environments('make') } as never,
          start: { importProtection } as never,
          watchEdits: edited,
        }),
      ),
    ).toEqual(expected)
  })

  test('Rsbuild dev: the first compile and the one after an edit of the route fail with the context', async () => {
    const recorder = violationRecorder(importProtection)
    const server = await startRsbuildStartDevServer({
      browser: true,
      config: {
        tools: { htmlPlugin: false },
        environments: environments('make'),
      } as never,
      start: { importProtection: recorder.importProtection },
      files: childFiles(true),
    })
    const state = async (since: number) => {
      await fetch(new URL('/', server.url))
      const errors = reportedErrors(server, since)
      return {
        errors: settlementErrors(errors),
        reported: mocked({ root: server.root, ...recorder }),
        context: errors.some((text) => text.includes('src/w.client.ts')),
        traces: traces({ root: server.root, ...recorder }),
      }
    }
    expect(await state(0)).toEqual(expected)
    const since = server.diagnostics.length
    await server.edit(edited)
    expect(await state(since)).toEqual(expected)
  })

  test('Rsbuild build, side-effect-free, the child reading a barrel that imports the denied file and re-exports its binding: the build fails with one error of the violation', async () => {
    const error = await buildStart({
      bundler: 'rsbuild',
      files: {
        ...childFiles(false),
        'src/r.ts': `import { read } from './relay'
;(globalThis as any).readHeld = () => String(read())
export {}
`,
        'src/relay.ts': `import { read } from './w.client'
export { read }
`,
        'src/w.client.ts': `export const read = () => 'CHILD_BODY'\n`,
      },
      sideEffects: false,
      entry: 'src/entry.ts',
      rsbuildConfig: { environments: environments('make') } as never,
      start: { importProtection } as never,
    }).catch((e: unknown) => e)
    expect(error, 'the build fails').toBeInstanceOf(StartBuildError)
    const failed = error as StartBuildError
    expect({
      errors: failed.errors.filter((text) => text.includes('src/w.client.ts'))
        .length,
      told: failed.violations.length,
    }).toEqual({ errors: 1, told: 1 })
  })
})
