/**
 * Rsbuild (RSC off) judges a module the compilation holds by itself (an
 * include, an entry include, an unnamed entry) as in the app (SPEC J6.7):
 * exempt `r.ts` keeps denied `d.client.ts` real, while `w.client.ts`, reached
 * through a checked context and importing `r.ts`, is its mock and the one
 * report.
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import {
  reportedErrors,
  startRsbuildStartDevServer,
} from '../../rsbuild-dev-server'
import {
  violationRecorder,
  violationsOf,
} from '../../importProtection/start-apps'
import { documentRoot, reported, routerModule } from './hosts'
import type { ChannelDiagnostic } from '@tanstack/compiler-test-utils/diagnostic-channel'

const files = {
  'src/router.ts': routerModule,
  'src/routes/__root.tsx': documentRoot,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: Home })
function Home() {
  return <main>home</main>
}
`,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
  'src/r.ts': `import { value } from './d.client'
;(globalThis as any).__R = () => 'R:' + String(value())
export {}
`,
  'src/d.client.ts': `import { read } from './g'
export const value = () => 'D:' + String(read())
`,
  'src/g.ts': `import { read as viaPattern } from './wPattern'
if (false) import('./w.client')
export const read = () => String(viaPattern())
`,
  'src/wPattern.ts': `const files = import.meta.webpackContext('./', {
  recursive: false,
  regExp: /^\\.\\/w\\.client\\.ts$/,
})
export const read = () => files('./w.client.ts').value()
`,
  'src/w.client.ts': `import './r'
export const value = () => 'W_REAL'
`,
}

const touched = {
  'src/g.ts': `${files['src/g.ts']}// touched\n`,
}

const importProtection = {
  behavior: 'mock' as const,
  mockAccess: 'off' as const,
  exclude: ['**/r.ts', '**/g.ts'],
}

/** `late`: a global include after the settlement's first run. */
type Hold = 'global include' | 'entry include' | 'unnamed entry' | 'late'

const environments = (hold: Hold) => ({
  ssr: {
    tools: {
      rspack: (config: any, { rspack }: any) => {
        if (hold === 'unnamed entry') {
          config.plugins.push(
            new rspack.EntryPlugin(config.context, './src/r.ts'),
          )
          return
        }
        config.plugins.push({
          apply(compiler: any) {
            compiler.hooks.finishMake.tapAsync(
              { name: 'test:include', stage: hold === 'late' ? 0 : -100 },
              (compilation: any, done: (error?: unknown) => void) => {
                compilation.addInclude(
                  config.context,
                  rspack.EntryPlugin.createDependency('./src/r.ts'),
                  hold === 'entry include' ? { name: 'index' } : {},
                  (error: unknown) => done(error ?? undefined),
                )
              },
            )
          },
        })
      },
    },
  },
})

const settlementErrors = (diagnostics: ReadonlyArray<ChannelDiagnostic>) =>
  diagnostics
    .map(({ text }) => text)
    .filter((text) =>
      /Reached by checked importers|did not settle|could not settle/.test(text),
    )

const expected = {
  errors: [],
  served: { d: true, w: false },
  reported: [{ importer: 'src/wPattern.ts', specifier: 'src/w.client.ts' }],
}

function outcome(built: Awaited<ReturnType<typeof buildStart>>) {
  const server = built.ssr.chunks.map(({ code }) => code).join('\n')
  return {
    errors: settlementErrors([...built.firstBuild, ...built.diagnostics]),
    served: { d: /["'`]D:["'`]/.test(server), w: server.includes('W_REAL') },
    reported: reported(built),
  }
}

describe('Rsbuild build, a module the server compiler holds by itself, imported by a denied module served as its mock', () => {
  test.each<Hold>(['global include', 'entry include', 'unnamed entry', 'late'])(
    '%s: the held module supports its imports, the denied importer is its mock',
    async (hold) => {
      const built = await buildStart({
        bundler: 'rsbuild',
        files,
        entry: 'src/entry.ts',
        rsbuildConfig: { environments: environments(hold) } as never,
        start: { importProtection } as never,
      })
      expect(outcome(built)).toEqual(expected)
    },
  )
})

describe('rsbuild build --watch, the same source after an edit of the exempt importer', () => {
  test.each<Hold>(['global include', 'late'])(
    '%s: the rebuild serves what a fresh build serves',
    async (hold) => {
      const built = await buildStart({
        bundler: 'rsbuild',
        files,
        entry: 'src/entry.ts',
        rsbuildConfig: { environments: environments(hold) } as never,
        start: { importProtection } as never,
        watchEdits: touched,
      })
      expect(outcome(built)).toEqual(expected)
    },
  )
})

describe('Rsbuild dev, a module the server compiler holds by itself', () => {
  test('the first compile and the one after an edit report the context, no error', async () => {
    const recorder = violationRecorder(importProtection)
    const server = await startRsbuildStartDevServer({
      browser: true,
      config: {
        tools: { htmlPlugin: false },
        environments: environments('global include'),
      } as never,
      start: { importProtection: recorder.importProtection },
      files,
    })
    const state = async (since: number) => {
      await fetch(new URL('/', server.url))
      return {
        errors: [
          ...reportedErrors(server, since),
          ...settlementErrors(server.diagnostics.slice(since)),
        ],
        reported: [
          ...new Set(
            violationsOf({ root: server.root, ...recorder }).map(
              ({ specifier }) => specifier,
            ),
          ),
        ].sort(),
      }
    }
    expect(await state(0)).toEqual({
      errors: [],
      reported: ['src/w.client.ts'],
    })
    const since = server.diagnostics.length
    await server.edit(touched)
    expect(await state(since)).toEqual({
      errors: [],
      reported: ['src/w.client.ts'],
    })
  })
})
