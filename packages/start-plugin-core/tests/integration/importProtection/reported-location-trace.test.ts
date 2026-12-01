/**
 * A build's violation trace is a real import chain from an entry to the
 * importer, each import located on its line in the user's file (SPEC J6.5,
 * §5.19).
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import {
  inEnvironment,
  isAt,
  rejection,
  violationsOf,
} from '../../importProtection/start-apps'
import type { StartBuildOptions, StartBundler } from '../../build-harness'
import type { Violation } from '../../importProtection/start-apps'
import type { ViolationInfo } from '../../importProtection/public-types'

type Options = Pick<StartBuildOptions, 'sourcemap' | 'viteConfig'>

const buildFailure = (
  bundler: StartBundler,
  files: Record<string, string>,
  options: Options = {},
) =>
  rejection(buildStart({ bundler, files, entry: 'src/entry.ts', ...options }))

/** The report of the one violation of a failed build. */
function reportOf(error: Awaited<ReturnType<typeof buildFailure>>): Violation {
  const [report, ...others] = violationsOf(error)
  expect(others).toEqual([])
  return report!
}

const buildReport = async (
  bundler: StartBundler,
  files: Record<string, string>,
  options?: Options,
) => reportOf(await buildFailure(bundler, files, options))

const modulesOf = (trace: Violation['trace']) =>
  trace.map(({ at }) => at.replace(/(?::\d+)+$/, ''))

const clientEntries = ['harness/client-entry.ts', 'src/entry.ts']

const fromEntry = (modules: Array<string>) =>
  modules.slice(Math.max(0, modules.indexOf('src/entry.ts')))

const realChains = [
  ['src/entry.ts', 'src/a.ts', 'src/s.ts'],
  ['src/entry.ts', 'src/a.ts', 'src/c.ts', 'src/s.ts'],
]

const secretServer = {
  'src/secret.server.ts': `export const secret = () => 'secret'\n`,
}

const chain = {
  ...secretServer,
  'src/b.ts': `// helper
export const one = 1
import { secret } from './secret.server' /* ORIGINAL_IMPORT */
export const leak = () => secret() /* ORIGINAL_USE */
`,
  'src/a.ts': `export const two = 2
export const three = 3
import { leak } from './b'
export const page = () => leak()
`,
  'src/entry.ts': `export const zero = 0
export * from './a'
`,
}

const atChainImporter = (importer: string) =>
  ['src/b.ts:4:27', 'src/b.ts:3'].some((place) => isAt(importer, place))

const leakingB = {
  ...secretServer,
  'src/b.ts': `import { secret } from './secret.server'
export const leak = () => secret()
`,
}

describe.each(startBundlers)(
  '%s build: the report of a violation',
  (bundler) => {
    let chainFailure: ReturnType<typeof buildFailure> | undefined
    const failureOfChain = () => (chainFailure ??= buildFailure(bundler, chain))
    const reportOfChain = async () => reportOf(await failureOfChain())

    test('the trace lists each import from the entry, located on its line', async () => {
      const { importer, trace } = await reportOfChain()
      expect(atChainImporter(importer), importer).toBe(true)
      expect(clientEntries).toContain(modulesOf(trace)[0])
      expect(
        trace.slice(-3).map(({ at, imports }) => ({ at, imports })),
      ).toEqual([
        {
          at: expect.stringMatching(/^src\/entry\.ts:2(?::\d+)?$/),
          imports: './a',
        },
        {
          at: expect.stringMatching(/^src\/a\.ts:3(?::\d+)?$/),
          imports: './b',
        },
        { at: importer, imports: './secret.server' },
      ])
    })

    // `src/b.ts` starts with a comment compiling drops: a compiled frame shows other lines.
    test("the printed report shows the importer's original source at its location", async () => {
      const error = await failureOfChain()
      const { importer } = reportOf(error)
      expect(atChainImporter(importer), importer).toBe(true)
      const line = Number(/^src\/b\.ts:(\d+)/.exec(importer)![1])
      const original = chain['src/b.ts'].split('\n')[line - 1]!
      expect(
        error.errors.some((message) => message.includes(original)),
        error.errors.join('\n'),
      ).toBe(true)
    })

    test('the trace is a real import chain from the entry to the importer', async () => {
      const { trace } = await buildReport(bundler, {
        ...secretServer,
        'src/s.ts': `import { secret } from './secret.server'
export const s = () => secret()
`,
        'src/c.ts': `import { s } from './s'\nexport const c = () => s()\n`,
        'src/a.ts': `import { c } from './c'
import { s } from './s'
export const page = () => c() + s()
`,
        'src/entry.ts': `export * from './a'\n`,
      })
      expect(realChains).toContainEqual(fromEntry(modulesOf(trace)))
    })

    // Main bug: Vite's trace leaves out modules outside `src` (KNOWN-BUGS.md).
    test('the trace goes through modules outside the source directory', async () => {
      const { trace } = await buildReport(bundler, {
        ...leakingB,
        'shared/a.ts': `import { leak } from '../src/b'
export const page = () => leak()
`,
        'src/entry.ts': `export * from '../shared/a'\n`,
      })
      expect(modulesOf(trace).slice(-3)).toEqual([
        'src/entry.ts',
        'shared/a.ts',
        'src/b.ts',
      ])
    })

    test('the trace of a mock-mode build reaches a split route component from the entry', async () => {
      // Each violation as `onViolation` reads it when called.
      const snapshots: Array<ViolationInfo> = []
      const build = await buildStart({
        bundler,
        files: {
          ...secretServer,
          'src/format.ts': `export const format = (s: string) => '[' + s + ']'\n`,
          'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { secret } from '../secret.server'
import { format } from '../format'
export const Route = createFileRoute('/')({
  component: () => format(secret()),
})
`,
          'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
          'src/entry.ts': `export { getRouter } from './router'\n`,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: {
            behavior: 'mock',
            onViolation: (violation: unknown) => {
              const info = violation as ViolationInfo
              snapshots.push({ ...info, trace: [...info.trace] })
            },
          },
        },
      })
      const reports = violationsOf(
        inEnvironment({ root: build.root, violations: snapshots }, 'client'),
      )
      expect(reports).toHaveLength(1)
      const files = modulesOf(reports[0]!.trace).filter(
        (file, i, all) => file !== all[i - 1],
      )
      expect(clientEntries).toContain(files[0])
      expect(files.slice(-3)).toEqual([
        'src/router.ts',
        'src/routeTree.gen.ts',
        'src/routes/index.tsx',
      ])
    })
  },
)

test('vite build with experimental.bundledDev: the trace of a violation under a module of src/routes leads from the entry through it', async () => {
  const { trace } = await buildReport(
    'vite',
    {
      ...leakingB,
      'src/routes/page.ts': `export { leak } from '../b'\n`,
      'src/entry.ts': `export * from './routes/page'\n`,
    },
    { viteConfig: { experimental: { bundledDev: true } } },
  )
  expect(modulesOf(trace).slice(-3)).toEqual([
    'src/entry.ts',
    'src/routes/page.ts',
    'src/b.ts',
  ])
})

// A scope-hoisted entry module has no `resource` of its own; the trace must still stop at it.
describe.each(startBundlers)('%s build', (bundler) => {
  test('the trace starts at the entry when a module imports the entry back', async () => {
    const { importer, trace } = await buildReport(bundler, {
      ...leakingB,
      // Calls `start` itself: both bundlers drop a client entry's unused exports.
      'src/client.tsx': `import { page } from './a'
export const start = () => page()
start()
`,
      'src/back.ts': `import * as app from './client'\nexport const back = app\n`,
      'src/a.ts': `import { leak } from './b'
import { back } from './back'
export const page = () => [leak(), back]
`,
      'src/entry.ts': `export * from './a'\n`,
    })
    expect(modulesOf(trace)[0]).toBe('src/client.tsx')
    expect(modulesOf(trace).slice(-3)).toEqual([
      'src/client.tsx',
      'src/a.ts',
      'src/b.ts',
    ])
    expect(trace.at(-1)!.at).toBe(importer)
  })
})

const movedImports: Record<
  string,
  { files: Record<string, string>; step: string; line: number }
> = {
  'a leading comment': {
    files: {
      ...leakingB,
      'src/a.ts': `import { leak } from './b'\nexport const page = () => leak()\n`,
      'src/entry.ts': `// entry
export const zero = 0
export * from './a'
`,
    },
    step: 'src/entry.ts',
    line: 3,
  },
  'a blank line': {
    files: {
      ...leakingB,
      'src/a.ts': `export const two = 2

import { leak } from './b'
export const page = () => leak()
`,
      'src/entry.ts': `export * from './a'\n`,
    },
    step: 'src/a.ts',
    line: 3,
  },
  'a type-only import': {
    files: {
      ...leakingB,
      'src/types.ts': `export type Count = number\n`,
      'src/a.ts': `import type { Count } from './types'
export const count: Count = 1
import { leak } from './b'
export const page = () => leak() + count
`,
      'src/entry.ts': `export * from './a'\n`,
    },
    step: 'src/a.ts',
    line: 3,
  },
}

describe('the trace locates each import on its line after compiling moved it', () => {
  test.each(
    (
      [
        ['rsbuild', true],
        ['rsbuild', false],
        ['vite', false],
      ] as const
    ).flatMap(([bundler, sourcemap]) =>
      Object.entries(movedImports).map(([name, moved]) => ({
        name,
        build: `${bundler} build${sourcemap ? ' with source maps' : ''}`,
        bundler,
        sourcemap,
        ...moved,
      })),
    ),
  )(
    '$build: after $name',
    async ({ bundler, sourcemap, files, step, line }) => {
      const { trace } = await buildReport(bundler, files, { sourcemap })
      const at = trace.find((candidate) => candidate.at.startsWith(`${step}:`))
      expect(Number(at?.at.split(':')[1])).toBe(line)
    },
  )
})

test('vite build: an import another plugin generated where its source map maps nothing has no location', async () => {
  // a transform before Start's appends the import to the module's only line,
  // and its map ends the mapped segment where the generated text begins
  const generated = {
    name: 'test:generated-import',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      return id.endsWith('.widget')
        ? {
            code: `${code} import { secret } from './secret.server'; console.log(secret)`,
            map: {
              version: 3,
              sources: [id],
              sourcesContent: [code],
              names: [],
              mappings: 'AAAA,sB',
            },
          }
        : null
    },
  }
  const { importer } = await buildReport(
    'vite',
    {
      ...secretServer,
      'src/example.widget': `console.log('widget');`,
      'src/entry.ts': `import './example.widget'\n`,
    },
    { viteConfig: { plugins: [generated] } },
  )
  expect(importer).toBe('src/example.widget')
})

describe.each(startBundlers)('%s build', (bundler) => {
  // (the file is its own violation, SPEC J6.6: its report locates the call)
  test('of two import() calls with a variable path, the report never names the one that cannot reach the denied file', async () => {
    const error = await buildFailure(bundler, {
      'src/docs/intro.ts': `export const text = 'intro'\n`,
      'src/lib/secret.server.ts': `export const secret = () => 'secret'\n`,
      'src/entry.ts': `export const docs = (name: string) => import(\`./docs/\${name}.ts\`)
export const lib = (name: string) => import(\`./lib/\${name}.ts\`)
;(globalThis as any).app = { docs, lib }
`,
    })
    expect(reportOf(error).importer).toBe('src/lib/secret.server.ts')
    const text = error.diagnostics.map((d) => d.text).join('\n')
    expect(text).not.toContain('src/entry.ts:1:')
  })
})

describe.each(startBundlers)('%s build', (bundler) => {
  test('a pattern import after a regular expression holding a quote is located at its call', async () => {
    const call = {
      vite: `import.meta.glob('./lib/*.ts', { eager: true })`,
      rsbuild: `import.meta.webpackContext('./lib', { recursive: false, regExp: /\\.ts$/ })`,
    }[bundler]
    const error = await buildFailure(bundler, {
      'src/lib/secret.server.ts': `export const secret = () => 'secret'\n`,
      'src/entry.ts': `const quote = /'/
export const modules = ${call}
;(globalThis as any).app = { quote, modules }
`,
    })
    expect(reportOf(error).importer).toBe('src/lib/secret.server.ts')
    expect(error.diagnostics.map((d) => d.text).join('\n')).toContain(
      'src/entry.ts:2:24',
    )
  })
})
