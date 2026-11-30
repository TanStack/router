// Rsbuild: a change to what a module's compile read reaches the module, live,
// after a restore from the persistent cache with the change made while the
// dev server or the build was down, and live after an unchanged restore. The
// client and server outputs of each equal a cold build's (acceptance test 6,
// arch-merged-v8 §6; import protection's rows: test 8).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { documentRootFile } from '../../request-probe'
import {
  locationIn,
  relevantViolations,
  violationLabel,
  violationRecorder,
} from '../../importProtection/start-apps'
import { rsbuildEntries } from '../route-css-cases'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'
import type { TanStackStartRsbuildInputConfig } from '../../../src/rsbuild'
import type { ExpectedViolation } from '../../importProtection/start-apps'

const compileTimeout = 30_000
const cache = { performance: { buildCache: true } }

const plainBase = `export const base = {
  handler: (fn: () => Promise<string>) => fn,
}
`
const builderBase = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`
const reader = (name: string, from: string) =>
  `import { base } from '${from}'
export const ${name} = base.handler(async () => 'MARK_${name.toUpperCase()}')
`
const entryOf = (...names: Array<string>) =>
  `${names.map((name) => `import { ${name} } from './${name}'`).join('\n')}
;(globalThis as any).kept = [${names.join(', ')}]
`
const marker = `import '@tanstack/react-start/server-only'\n`
const widget = (head: string) => `${head}export const widget = () => 'MARK_B'\n`

/** Each marker and whether the output holds it. */
type Marks = Record<string, boolean>

interface Row {
  name: string
  files: Record<string, string>
  /** The change (`null` deletes). */
  change: Record<string, string | null>
  /** The markers each output holds once the change is in (a cold build's). */
  client: Marks
  ssr: Marks
  start?: TanStackStartRsbuildInputConfig
  /** False: the files before the change do not build (an import of a file that does not exist yet). */
  builds?: boolean
}

const rows: Array<Row> = [
  {
    name: 'a kind change behind a kept import',
    files: {
      'src/lib/base.ts': plainBase,
      'src/a.ts': reader('a', './lib/base'),
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/lib/base.ts': builderBase },
    client: { MARK_A: false },
    ssr: { MARK_A: true },
  },
  {
    name: 'a kind change behind an erased import',
    files: {
      'src/lib/base.ts': builderBase,
      'src/a.ts': reader('a', './lib/base'),
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/lib/base.ts': plainBase },
    client: { MARK_A: true },
    ssr: { MARK_A: true },
  },
  {
    name: 'a marker added',
    files: {
      'src/b.ts': widget(''),
      'src/a.ts': `import { widget } from './b'\nexport const a = () => widget()\n`,
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/b.ts': widget(marker) },
    client: { MARK_B: false },
    ssr: { MARK_B: true },
    start: { importProtection: { behavior: 'mock' } },
  },
  {
    name: 'a marker removed',
    files: {
      'src/b.ts': widget(marker),
      'src/a.ts': `import { widget } from './b'\nexport const a = () => widget()\n`,
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/b.ts': widget('') },
    client: { MARK_B: true },
    ssr: { MARK_B: true },
    start: { importProtection: { behavior: 'mock' } },
  },
  {
    name: 'a star override deleted',
    files: {
      'src/factories.ts': `export * from '@tanstack/react-start'
export function createServerOnlyFn<T>(fn: T): T {
  return fn
}
`,
      'src/a.ts': `import { createServerOnlyFn } from './factories'
export const a = createServerOnlyFn(() => 'MARK_SO')
`,
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/factories.ts': `export * from '@tanstack/react-start'\n` },
    client: { MARK_SO: false },
    ssr: { MARK_SO: true },
  },
  {
    name: 'a file created that takes a resolution, behind a kept barrel',
    files: {
      'src/lib/index.ts': `export { base } from './base'\n`,
      'src/lib/base/index.ts': plainBase,
      'src/a.ts': reader('a', './lib'),
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/lib/base.ts': builderBase },
    client: { MARK_A: false },
    ssr: { MARK_A: true },
  },
  {
    name: 'a file removed that took a resolution, behind a kept barrel',
    files: {
      'src/lib/index.ts': `export { base } from './base'\n`,
      'src/lib/base/index.ts': plainBase,
      'src/lib/base.ts': builderBase,
      'src/a.ts': reader('a', './lib'),
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/lib/base.ts': null },
    client: { MARK_A: true },
    ssr: { MARK_A: true },
  },
  {
    name: 'a file created that takes a resolution, behind a namespace export',
    files: {
      'src/lib/index.ts': `export * as kit from './kit'\n`,
      'src/lib/kit/index.ts': plainBase,
      'src/a.ts': `import { kit } from './lib'
export const a = kit.base.handler(async () => 'MARK_A')
`,
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/lib/kit.ts': builderBase },
    client: { MARK_A: false },
    ssr: { MARK_A: true },
  },
  {
    name: "a file created that takes a resolution inside a local export's value",
    files: {
      'src/lib/factory/index.ts': `export const make = () => ({
  handler: (fn: () => Promise<string>) => fn,
})
`,
      'src/lib/base.ts': `import { make } from './factory'\nexport const base = make()\n`,
      'src/a.ts': reader('a', './lib/base'),
      'src/entry.ts': entryOf('a'),
    },
    change: {
      'src/lib/factory.ts': `export { createServerFn as make } from '@tanstack/react-start'\n`,
    },
    client: { MARK_A: false },
    ssr: { MARK_A: true },
  },
  ...([true, false] as const).map(
    (exempt): Row => ({
      name: `a denied file a bare import resolved to, deleted: the allowed fallback behind it, ${exempt ? 'with an exempt importer that keeps the file a module' : 'with no other importer'}`,
      files: {
        'src/lib/thing.ts': `;(globalThis as any).marks = ['MARK_DENIED']\n`,
        'src/lib/thing/index.ts': `;(globalThis as any).marks = ['MARK_FALLBACK']\n`,
        'src/a.ts': `import './lib/thing'\nexport const a = 1\n`,
        ...(exempt && {
          'src/exempt/e.ts': `import '../lib/thing'\nexport const e = 1\n`,
        }),
        'src/entry.ts': exempt
          ? `import { a } from './a'\nimport { e } from './exempt/e'\n;(globalThis as any).kept = [a, e]\n`
          : entryOf('a'),
      },
      change: { 'src/lib/thing.ts': null },
      client: { MARK_DENIED: false, MARK_FALLBACK: true },
      ssr: { MARK_DENIED: false, MARK_FALLBACK: true },
      start: {
        importProtection: {
          behavior: 'mock',
          client: { files: ['**/src/lib/thing.ts'] },
          ignoreImporters: ['**/exempt/*.ts'],
        },
      },
    }),
  ),
  {
    name: 'an import whose file does not exist yet, then created as a builder',
    files: {
      'src/a.ts': reader('a', './lib/base'),
      'src/entry.ts': entryOf('a'),
    },
    change: { 'src/lib/base.ts': builderBase },
    client: { MARK_A: false },
    ssr: { MARK_A: true },
    builds: false,
  },
  {
    name: 'a split route component whose module reads a factory: a file created over its resolution',
    files: routeApp(plainBase, 'src/lib/base/index.ts'),
    change: { 'src/lib/base.ts': builderBase },
    client: { MARK_ROUTE: false },
    ssr: { MARK_ROUTE: true },
  },
  {
    name: "a split route component whose module reads a factory: the factory's kind changed",
    files: routeApp(builderBase, 'src/lib/base.ts'),
    change: { 'src/lib/base.ts': plainBase },
    client: { MARK_ROUTE: true },
    ssr: { MARK_ROUTE: true },
  },
]

/** A route whose component (split into its chunk) calls a function its module makes with `base`. */
function routeApp(base: string, at: string): Record<string, string> {
  return {
    ...rsbuildEntries,
    'src/routes/__root.tsx': documentRootFile,
    [at]: base,
    'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { base } from '../lib/base'
const load = base.handler(async () => 'MARK_ROUTE')
export const Route = createFileRoute('/')({
  component: () => <button onClick={() => load()}>go</button>,
})
`,
  }
}

/** Writes `change` while nothing runs (`null` deletes). */
function writeOffline(root: string, change: Row['change']): void {
  for (const [file, text] of Object.entries(change)) {
    const at = path.join(root, file)
    if (text === null) {
      fs.rmSync(at)
    } else {
      fs.mkdirSync(path.dirname(at), { recursive: true })
      fs.writeFileSync(at, text)
    }
  }
}

const changed = (row: Row) => {
  const files: Record<string, string> = { ...row.files }
  for (const [file, text] of Object.entries(row.change)) {
    if (text === null) {
      delete files[file]
    } else {
      files[file] = text
    }
  }
  return files
}

const entryOption = (files: Record<string, string>) =>
  'src/entry.ts' in files ? { entry: 'src/entry.ts' } : {}

const marksIn = (code: string, marks: Marks): Marks =>
  Object.fromEntries(
    Object.keys(marks).map((mark) => [mark, code.includes(mark)]),
  )

const devMarks = async (server: RsbuildDevServer, row: Row) => ({
  client: marksIn(
    Object.values(await server.outputs('client')).join('\n'),
    row.client,
  ),
  ssr: marksIn(Object.values(await server.outputs('ssr')).join('\n'), row.ssr),
})

const buildMarks = (
  build: Awaited<ReturnType<typeof buildStart>>,
  row: Row,
) => ({
  client: Object.fromEntries(
    Object.keys(row.client).map((m) => [
      m,
      build.client.where(m) !== 'nowhere',
    ]),
  ),
  ssr: Object.fromEntries(
    Object.keys(row.ssr).map((m) => [m, build.ssr.where(m) !== 'nowhere']),
  ),
})

describe.each(rows)('Rsbuild: $name', (row) => {
  const expected = { client: row.client, ssr: row.ssr }
  const builds = row.builds !== false

  test.runIf(builds)('a cold build', async () => {
    const files = changed(row)
    const build = await buildStart({
      bundler: 'rsbuild',
      files,
      ...entryOption(files),
      ...(row.start && { start: row.start }),
    })
    expect(buildMarks(build, row)).toEqual(expected)
  })

  test.runIf(builds)(
    'a build restored from the cache after the change',
    async () => {
      const first = await buildStart({
        bundler: 'rsbuild',
        files: row.files,
        ...entryOption(row.files),
        ...(row.start && { start: row.start }),
        rsbuildConfig: cache,
      })
      const build = await first.rebuild(row.change)
      expect(buildMarks(build, row)).toEqual(expected)
    },
  )

  test('a dev server restarted on its cache after the change', async () => {
    const first = await startRsbuildStartDevServer({
      compileTimeout,
      config: cache,
      files: row.files,
      ...(row.start && { start: row.start }),
    })
    await first.stop()
    writeOffline(first.root, row.change)
    const server = await first.restart()
    expect(server.errors).toEqual([])
    expect(await devMarks(server, row)).toEqual(expected)
  })

  test('live', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: row.files,
      ...(row.start && { start: row.start }),
    })
    await server.edit(row.change)
    expect(server.errors).toEqual([])
    expect(await devMarks(server, row)).toEqual(expected)
  })

  test('live after an unchanged restore', async () => {
    const first = await startRsbuildStartDevServer({
      compileTimeout,
      config: cache,
      files: row.files,
      ...(row.start && { start: row.start }),
    })
    const server = await first.restart()
    await server.edit(row.change)
    expect(server.errors).toEqual([])
    expect(await devMarks(server, row)).toEqual(expected)
  })
})

// A file no module of the client imports (its import erased) is still read
// by its readers' compiles: its change rebuilds them, also when a reader is
// saved in the same batch, and an edit back after that batch reaches both.
test('Rsbuild dev: a consulted file that is no module, changed with a save of one reader, then put back', async () => {
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    files: {
      'src/lib/base.ts': builderBase,
      'src/a.ts': reader('a', './lib/base'),
      'src/c.ts': reader('c', './lib/base'),
      'src/entry.ts': entryOf('a', 'c'),
    },
  })
  const client = async () =>
    marksIn(Object.values(await server.outputs('client')).join('\n'), {
      MARK_A: true,
      MARK_C: true,
    })
  expect(await client()).toEqual({ MARK_A: false, MARK_C: false })
  await server.edit({
    'src/lib/base.ts': plainBase,
    'src/c.ts': `${reader('c', './lib/base')}// saved\n`,
  })
  expect(server.errors).toEqual([])
  expect(await client()).toEqual({ MARK_A: true, MARK_C: true })
  await server.edit({ 'src/lib/base.ts': builderBase })
  expect(server.errors).toEqual([])
  expect(await client()).toEqual({ MARK_A: false, MARK_C: false })
})

// Test 8 on Rsbuild: a marker flip reaches each importer, reported once, at
// the denied import.
describe('Rsbuild dev: a marker flip with an exempt and a denied importer', () => {
  const files = (head: string) => ({
    'src/b.ts': widget(head),
    'src/a.ts': `import { widget } from './b'\nexport const a = () => widget()\n`,
    'src/exempt/e.ts': `import { widget } from '../b'\nexport const e = () => widget()\n`,
    'src/entry.ts': `import { a } from './a'\nimport { e } from './exempt/e'\n;(globalThis as any).kept = [a, e]\n`,
  })
  const denied: ExpectedViolation = {
    environment: 'client',
    use: locationIn('src/a.ts', files('')['src/a.ts'], 2, 'widget()'),
    also: ['src/a.ts:1', 'src/b.ts:1'],
  }

  test.each([
    ['live', false],
    ['after an unchanged restore', true],
  ])('%s: marked, then unmarked', async (_, restore) => {
    const recorder = violationRecorder({
      ignoreImporters: ['**/exempt/*.ts'],
    })
    let server = await startRsbuildStartDevServer({
      compileTimeout,
      files: files(''),
      ...(restore && { config: cache }),
      start: { importProtection: recorder.importProtection },
    })
    if (restore) {
      server = await server.restart()
    }
    const client = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(recorder.violations).toEqual([])
    await server.edit({ 'src/b.ts': widget(marker) })
    expect(server.errors).toEqual([])
    expect(
      relevantViolations({ root: server.root, ...recorder }, [denied]),
    ).toEqual([violationLabel(denied)])
    // (the exempt importer keeps the real module)
    expect(await client()).toContain('MARK_B')
    const since = recorder.violations.length
    await server.edit({ 'src/b.ts': widget('') })
    expect(server.errors).toEqual([])
    expect(recorder.violations.slice(since)).toEqual([])
    expect(await client()).toContain('MARK_B')
  })

  test('a denied bare import, the only route to the file: marked, then unmarked', async () => {
    const recorder = violationRecorder()
    const app = {
      'src/b.ts': `;(globalThis as any).marks = ['MARK_B']\n`,
      'src/a.ts': `import './b'\nexport const a = 1\n`,
      'src/entry.ts': entryOf('a'),
    }
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: app,
      start: { importProtection: recorder.importProtection },
    })
    const client = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(await client()).toContain('MARK_B')
    await server.edit({ 'src/b.ts': `${marker}${app['src/b.ts']}` })
    expect(server.errors).toEqual([])
    const bare: ExpectedViolation = {
      environment: 'client',
      use: 'src/a.ts:1',
      also: ['src/b.ts:1'],
    }
    expect(
      relevantViolations({ root: server.root, ...recorder }, [bare]),
    ).toEqual([violationLabel(bare)])
    expect(await client()).not.toContain('MARK_B')
    const since = recorder.violations.length
    await server.edit({ 'src/b.ts': app['src/b.ts'] })
    expect(server.errors).toEqual([])
    expect(recorder.violations.slice(since)).toEqual([])
    expect(await client()).toContain('MARK_B')
  })
})

// A linked directory retargeted while the build was down, to a file older
// than the cache: the restored build follows the link as a cold build does
// (Rspack resolves links: the record's `present` of the linked path changed).
describe('Rsbuild build: a linked directory retargeted offline', () => {
  const madeBy = (kind: 'plain' | 'builder') =>
    kind === 'plain'
      ? `export const make = () => ({
  handler: (fn: () => Promise<string>) => fn,
})
`
      : `export { createServerFn as make } from '@tanstack/react-start'\n`
  test.each([
    ['the reader keeping its import', 'plain', 'builder', false],
    ['the reader erasing its import', 'builder', 'plain', true],
  ] as const)('%s', async (_, before, after, inClient) => {
    const files = {
      'src/variants/one/factory.ts': madeBy(before),
      'src/variants/two/factory.ts': madeBy(after),
      'src/lib/base.ts': `import { make } from '../current/factory'\nexport const base = make()\n`,
      'src/a.ts': reader('a', './lib/base'),
      'src/entry.ts': entryOf('a'),
    }
    const marks = (build: Awaited<ReturnType<typeof buildStart>>) =>
      build.client.where('MARK_A') !== 'nowhere'
    const cold = await buildStart({
      bundler: 'rsbuild',
      files,
      entry: 'src/entry.ts',
      symlinks: { 'src/current': 'src/variants/two' },
    })
    expect(marks(cold)).toBe(inClient)
    const first = await buildStart({
      bundler: 'rsbuild',
      files,
      entry: 'src/entry.ts',
      symlinks: { 'src/current': 'src/variants/one' },
      rsbuildConfig: cache,
    })
    expect(marks(first)).toBe(!inClient)
    const link = path.join(first.root, 'src/current')
    fs.rmSync(link)
    fs.symlinkSync(path.join(first.root, 'src/variants/two'), link)
    expect(marks(await first.rebuild({}))).toBe(inClient)
  })
})
