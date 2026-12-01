/**
 * Rsbuild (RSC off): every compilation settles the modules it builds, a child
 * compilation's included, with modules that enter it late (SPEC J6.7). A
 * child compiler's exempt `r.ts` reaches denied `w.client.ts` only through a
 * checked context, so the build fails with the context's violation, reported
 * into the run that ran it.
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
  behavior: 'mock' as const,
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

  type When = 'make' | 'finishMake' | 'processAssets'

  /** A plugin running a child compiler of `r.ts` at `when`; `aborted`: a child `finishMake` tap throws before the settlement's. */
  const environments = (when: When, aborted?: 'recover' | 'propagate') => ({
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
                if (aborted) {
                  child.hooks.finishMake.tap(
                    { name: 'test:sidecar', stage: -100 },
                    () => {
                      throw new Error('SIDECAR_FAILED')
                    },
                  )
                }
                return new Promise<void>((resolve, reject) => {
                  child.runAsChild((error: unknown) =>
                    error && aborted !== 'recover' ? reject(error) : resolve(),
                  )
                })
              }
              if (when === 'make') {
                compiler.hooks.make.tapPromise('test:child', run)
              } else if (when === 'processAssets') {
                compiler.hooks.thisCompilation.tap(
                  'test:child',
                  (compilation: any) => {
                    compilation.hooks.processAssets.tapPromise(
                      'test:child',
                      () => run(compilation),
                    )
                  },
                )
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

  test.each<{ when: When }>([{ when: 'make' }, { when: 'processAssets' }])(
    'Rsbuild build, the child run in $when failing before its settlement, the plugin going on: the build fails with the context',
    async ({ when }) => {
      expect(
        await failure(
          buildStart({
            bundler: 'rsbuild',
            files: childFiles(false),
            entry: 'src/entry.ts',
            rsbuildConfig: {
              environments: environments(when, 'recover'),
            } as never,
            start: { importProtection } as never,
          }),
        ),
      ).toEqual(expected)
    },
  )

  test('Rsbuild build, the child failing before its settlement, the plugin failing with it: the violation is reported', async () => {
    const error = await buildStart({
      bundler: 'rsbuild',
      files: childFiles(false),
      entry: 'src/entry.ts',
      rsbuildConfig: {
        environments: environments('make', 'propagate'),
      } as never,
      start: { importProtection } as never,
    }).catch((e: unknown) => e)
    expect(error, 'the build fails').toBeInstanceOf(StartBuildError)
    expect(mocked(error as StartBuildError)).toEqual(['src/w.client.ts'])
  })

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

  describe('what a child requested is reported into the run that ran it', () => {
    const delay = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms))

    // How long `onViolation` waits for what must not happen first (the next run, the build returning).
    const answerBound = 250

    /** Whether a run's errors name the denied file, or `failed`. */
    type Outcome = boolean | 'failed'

    /** `environments`, the child in the compiler's first run only (`make` or a late `done` tap), recording each run's outcome. */
    const firstRunChild = (options: {
      when: 'make' | 'done'
      aborted?: 'recover' | 'propagate'
      outcomes: Array<Outcome>
      onCompilation?: () => void
    }) => ({
      ssr: {
        tools: {
          rspack: (config: any) => {
            config.plugins.push({
              apply(compiler: any) {
                let ran = false
                const run = (compilation: any) => {
                  if (compilation.compiler !== compiler || ran) {
                    return Promise.resolve()
                  }
                  ran = true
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
                  if (options.aborted) {
                    child.hooks.finishMake.tap(
                      { name: 'test:sidecar', stage: -100 },
                      () => {
                        throw new Error('SIDECAR_FAILED')
                      },
                    )
                  }
                  return new Promise<void>((resolve, reject) => {
                    child.runAsChild((error: unknown) =>
                      error && options.aborted === 'propagate'
                        ? reject(error)
                        : resolve(),
                    )
                  })
                }
                if (options.when === 'make') {
                  compiler.hooks.make.tapPromise('test:child', run)
                } else {
                  compiler.hooks.done.tapPromise(
                    { name: 'test:child', stage: 1000 },
                    (stats: any) => run(stats.compilation),
                  )
                }
                compiler.hooks.thisCompilation.tap('test:runs', () =>
                  options.onCompilation?.(),
                )
                compiler.hooks.done.tap(
                  { name: 'test:runs', stage: 2000 },
                  (stats: any) => {
                    const { errors = [] } = stats.toJson({
                      all: false,
                      errors: true,
                    })
                    options.outcomes.push(
                      errors.some((error: { message: string }) =>
                        error.message.includes('src/w.client.ts'),
                      ),
                    )
                  },
                )
                compiler.hooks.failed.tap('test:runs', () => {
                  options.outcomes.push('failed')
                })
              },
            })
          },
        },
      },
    })

    const twoRuns = (
      environments: ReturnType<typeof firstRunChild>,
      onViolation?: (info: { specifier: string }) => Promise<void>,
      files: Record<string, string> = {},
    ) =>
      buildStart({
        bundler: 'rsbuild',
        files: { ...childFiles(false), ...files },
        entry: 'src/entry.ts',
        rsbuildConfig: { environments } as never,
        start: { importProtection: { ...importProtection, onViolation } },
        builds: 2,
        samePlugins: true,
        rsbuildCompiler: true,
      }).then(
        () => 'built',
        (error: unknown) =>
          error instanceof StartBuildError ? error.errors : error,
      )

    test('a child run in a done tap after Start’s, failing before its settlement, the plugin going on: the run fails with the context, the next one builds', async () => {
      const outcomes: Array<Outcome> = []
      const last = await twoRuns(
        firstRunChild({ when: 'done', aborted: 'recover', outcomes }),
      )
      expect({ outcomes, last }).toEqual({
        outcomes: [true, false],
        last: 'built',
      })
    })

    test('a child failing before its settlement, the plugin failing with it, onViolation answering after the next run began or 250 ms: the next run begins once it answered, and builds', async () => {
      const outcomes: Array<Outcome> = []
      const events: Array<string> = []
      let nextCompilation = () => {}
      const last = await twoRuns(
        firstRunChild({
          when: 'make',
          aborted: 'propagate',
          outcomes,
          onCompilation: () => {
            events.push('compilation')
            nextCompilation()
          },
        }),
        async () => {
          await Promise.race([
            new Promise<void>((resolve) => {
              nextCompilation = resolve
            }),
            delay(answerBound),
          ])
          events.push('answered')
        },
      )
      expect({ outcomes, events, last }).toEqual({
        outcomes: ['failed', false],
        events: ['compilation', 'answered', 'compilation'],
        last: 'built',
      })
    })

    test('a child failing before its settlement with two violations, the plugin failing with it, onViolation rejecting: both are told, the next run builds, and nothing is left unhandled', async () => {
      const unhandled: Array<unknown> = []
      const listener = (reason: unknown) => {
        unhandled.push(String(reason))
      }
      process.on('unhandledRejection', listener)
      try {
        const outcomes: Array<Outcome> = []
        const told: Array<string> = []
        const last = await twoRuns(
          firstRunChild({ when: 'make', aborted: 'propagate', outcomes }),
          (info) => {
            told.push(info.specifier)
            return Promise.reject(new Error('CALLBACK_REJECTED'))
          },
          {
            'src/r.ts': `import { read } from './two'
;(globalThis as any).readHeld = () => String(read())
export {}
`,
            'src/two.ts': `import { value as w } from './w.client'
import { value as v } from './v.client'
export const read = () => w() + v()
`,
            'src/v.client.ts': `export const value = () => 'OTHER_BODY'\n`,
          },
        )
        await delay(0)
        expect({ outcomes, told: told.sort(), last, unhandled }).toEqual({
          outcomes: ['failed', false],
          told: ['./v.client', './w.client'],
          last: 'built',
          unhandled: [],
        })
      } finally {
        process.off('unhandledRejection', listener)
      }
    })

    test('Rsbuild build, a child failing before its settlement, the plugin failing with it, onViolation answering after the build returned or 250 ms: the build returns once it answered', async () => {
      const events: Array<string> = []
      let returned = () => {}
      const build = buildStart({
        bundler: 'rsbuild',
        files: childFiles(false),
        entry: 'src/entry.ts',
        rsbuildConfig: {
          environments: firstRunChild({
            when: 'make',
            aborted: 'propagate',
            outcomes: [],
          }),
        } as never,
        start: {
          importProtection: {
            ...importProtection,
            onViolation: async () => {
              await Promise.race([
                new Promise<void>((resolve) => {
                  returned = resolve
                }),
                delay(answerBound),
              ])
              events.push('answered')
            },
          },
        },
      })
      const error = await build.then(
        () => null,
        (e: unknown) => {
          events.push('returned')
          returned()
          return e
        },
      )
      expect(error, 'the build fails').toBeInstanceOf(StartBuildError)
      expect(events).toEqual(['answered', 'returned'])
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
})
