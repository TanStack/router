/**
 * Importers import protection does not check (outside `srcDirectory`, pattern
 * imports) and the denied files only they reach: the file gets the mock, a
 * build warns once per file and a dev server reports it (KNOWN-BUGS.md,
 * accepted limits, R89/R142). Control: an exempt plain import is real.
 */
import {
  captureDiagnostics,
  problems,
} from '@tanstack/compiler-test-utils/diagnostic-channel'
import { mentionsFile } from '@tanstack/compiler-test-utils/diagnostics'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import {
  startProtectedDevServer,
  violationRecorder,
} from '../../importProtection/start-apps'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import { importersIn, readScript, textPrelude } from './hosts'
import type { Recorded } from '../../importProtection/start-apps'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const compileTimeout = 60_000

const exemptDirs = { exclude: 'excluded', ignoreImporters: 'ignored' } as const
type Option = keyof typeof exemptDirs

const importProtection: ImportProtectionOptions = {
  behavior: 'mock',
  mockAccess: 'off',
  exclude: ['src/excluded/**'],
  ignoreImporters: ['**/ignored/*.ts'],
}

const recording = (name: string) =>
  `;((globalThis as any).loaded ??= []).push('${name}')
export const ${name} = () => 'MARK_${name}'
`

/** How `src/<dir>/` reaches `src/denied/<dir>-<kind>.server.ts` (a template: under `src/dyn/`). */
const patterns: Record<string, (dir: string, name: string) => string> = {
  plain: (
    dir,
    name,
  ) => `${textPrelude}import { ${name} } from '../denied/${dir}-plain.server'
export default () => text(${name}())
`,
  eager: (
    dir,
    name,
  ) => `${textPrelude}const modules = import.meta.glob('../denied/${dir}-eager*.ts', { eager: true })
export default () => Object.values(modules).map((m: any) => text(m.${name}()))
`,
  lazy: (
    dir,
    name,
  ) => `${textPrelude}const modules = import.meta.glob('../denied/${dir}-lazy*.ts')
export default () =>
  Promise.all(
    Object.values(modules).map((load) => load().then((m: any) => text(m.${name}()))),
  )
`,
  context: (
    dir,
    name,
  ) => `${textPrelude}const context = import.meta.webpackContext('../denied', { recursive: false, regExp: /${dir}-context[^/]*\\.ts$/ })
export default () => context.keys().map((key) => text(context(key).${name}()))
`,
  template: (dir, name) => `${textPrelude}export default (kind = 'template') =>
  import(\`../dyn/${dir}-\${kind}.server.ts\`).then((m) => [text(m.${name}())])
`,
}

interface Use {
  name: string
  importer: string
  denied: string
}

const exemptUse = (option: Option, kind: string): Use => ({
  name: `${exemptDirs[option]}_${kind}`,
  importer: `src/${exemptDirs[option]}/${kind}.ts`,
  denied: `src/${kind === 'template' ? 'dyn' : 'denied'}/${exemptDirs[option]}-${kind}.server.ts`,
})

const outsideUse: Use = {
  name: 'outside',
  importer: 'lib/outside.ts',
  denied: 'src/denied/outside.server.ts',
}

function appOf(kinds: Array<string>) {
  const files: Record<string, string> = {
    [outsideUse.denied]: recording(outsideUse.name),
    [outsideUse.importer]: `${textPrelude}import { outside } from '../src/denied/outside.server'
export default () => text(outside())
`,
  }
  const uses: Array<Use> = [outsideUse]
  for (const option of Object.keys(exemptDirs) as Array<Option>) {
    for (const kind of ['plain', ...kinds]) {
      const use = exemptUse(option, kind)
      uses.push(use)
      files[use.denied] = recording(use.name)
      files[use.importer] = patterns[kind]!(exemptDirs[option], use.name)
    }
  }
  files['src/entry.ts'] = `${uses
    .map(
      ({ name, importer }) =>
        `import ${name} from '${importer.startsWith('lib/') ? '../' : './'}${importer.replace(/^src\//, '').replace(/\.ts$/, '')}'`,
    )
    .join('\n')}
;(globalThis as any).uses = { ${uses.map(({ name }) => name).join(', ')} }
`
  files['src/router.ts'] = `import './entry'
export const getRouter = () => undefined
`
  return files
}

interface Read {
  values: Record<string, string>
  loaded: Array<string>
}

interface Outcome extends Read {
  reported: Array<string>
  unchecked?: Array<string>
}

const outcome = (read: Read, recorded: Recorded): Outcome => ({
  ...read,
  reported: importersIn(recorded, 'client'),
})

async function build(
  bundler: 'vite' | 'rsbuild',
  files: Record<string, string>,
  behavior: 'mock' | 'error' = 'mock',
): Promise<Outcome> {
  const built = await buildStart({
    bundler,
    files,
    entry: 'src/entry.ts',
    start: { importProtection: { ...importProtection, behavior } },
  })
  const { result } = await built.client.run(readScript)
  return {
    ...outcome(result as Read, built),
    unchecked: problems(built.diagnostics)
      .filter(({ severity }) => severity === 'warning')
      .map(({ text }) => text),
  }
}

async function viteDev(files: Record<string, string>): Promise<Outcome> {
  const recorder = violationRecorder(importProtection)
  const server = await startDevServer({
    browser: true,
    start: { importProtection: recorder.importProtection },
    files,
  })
  const { result } = await runViteClient(server, '/src/router.ts', readScript)
  await server.idle()
  return outcome(result as Read, { root: server.root, ...recorder })
}

/** A use got the real module when the client bundle holds its value. */
async function viteBundledDev(
  files: Record<string, string>,
  uses: Array<Use>,
): Promise<Outcome> {
  const server = await startProtectedDevServer(files, importProtection, {
    router: 'src/router.ts',
    bundledDev: { entry: 'src/router.ts' },
  })
  const bundle = Object.values(await server.clientBundle()).join('\n')
  const real = uses.filter(({ name }) => bundle.includes(`MARK_${name}`))
  return {
    values: Object.fromEntries(
      uses.map(({ name }) => [
        name,
        real.some((use) => use.name === name) ? `MARK_${name}` : 'mock',
      ]),
    ),
    loaded: real.map(({ name }) => name),
    reported: importersIn(server, 'client'),
  }
}

async function rsbuildDev(files: Record<string, string>): Promise<Outcome> {
  const recorder = violationRecorder(importProtection)
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    browser: true,
    hmr: false,
    files,
    start: { importProtection: recorder.importProtection },
  })
  const { result } = await captureDiagnostics(() =>
    runInClient(server, readScript),
  )
  return outcome((result as { result: Read }).result, {
    root: server.root,
    ...recorder,
  })
}

const viteKinds = ['eager', 'lazy', 'template']
const rsbuildKinds = ['context', 'template']

const hosts = [
  {
    name: 'vite build',
    kinds: viteKinds,
    build: 'vite' as const,
    run: (files: Record<string, string>) => build('vite', files),
  },
  { name: 'vite dev', kinds: viteKinds, run: viteDev },
  { name: 'vite bundledDev', kinds: viteKinds, run: viteBundledDev },
  {
    name: 'rsbuild build',
    kinds: rsbuildKinds,
    build: 'rsbuild' as const,
    run: (files: Record<string, string>) => build('rsbuild', files),
  },
  { name: 'rsbuild dev', kinds: rsbuildKinds, run: rsbuildDev },
]

function about(result: Outcome, uses: Array<Use>) {
  const files = uses.flatMap(({ importer, denied }) => [importer, denied])
  return {
    values: Object.fromEntries(
      uses.map(({ name }) => [name, result.values[name]]),
    ),
    loaded: uses
      .map(({ name }) => name)
      .filter((name) => result.loaded.includes(name)),
    reported: result.reported.filter((file) => files.includes(file)),
  }
}

const realModules = (uses: Array<Use>) => ({
  values: Object.fromEntries(uses.map(({ name }) => [name, `MARK_${name}`])),
  loaded: uses.map(({ name }) => name),
  reported: [],
})

const options = Object.keys(exemptDirs) as Array<Option>

const warnings = (unchecked: Array<string>, uses: Array<Use>) =>
  Object.fromEntries(
    uses.map(({ importer, denied }) => {
      const naming = unchecked.filter((text) => mentionsFile(text, denied))
      return [
        denied,
        {
          count: naming.length,
          namesImporter: naming.some((text) => mentionsFile(text, importer)),
        },
      ]
    }),
  )

const warnedAbout = (uses: Array<Use>, warned: Array<Use>) =>
  Object.fromEntries(
    uses.map(({ denied }) => {
      const once = warned.some((use) => use.denied === denied)
      return [denied, { count: once ? 1 : 0, namesImporter: once }]
    }),
  )

describe.each(hosts)('$name', ({ kinds, run, build: bundler }) => {
  const files = appOf(kinds)
  const allUses = [
    outsideUse,
    ...options.flatMap((option) =>
      ['plain', ...kinds].map((kind) => exemptUse(option, kind)),
    ),
  ]
  const mocked = [
    outsideUse,
    ...options.flatMap((option) =>
      kinds.map((kind) => exemptUse(option, kind)),
    ),
  ]
  let ran: Promise<Outcome> | undefined
  const result = () => (ran ??= run(files, allUses))

  test.each(options)(
    'an importer exempted by %s gets the real module of a denied file it imports, and is not reported',
    async (option) => {
      const uses = [exemptUse(option, 'plain')]
      expect(about(await result(), uses)).toEqual(realModules(uses))
    },
  )

  // Accepted limit (R89, KNOWN-BUGS.md): the in-scope denied file is judged at its own compile and mocked.
  test.fails(
    'an importer outside srcDirectory gets the real module of an in-scope denied file it imports, and is not reported',
    async () => {
      expect(about(await result(), [outsideUse])).toEqual(
        realModules([outsideUse]),
      )
    },
  )

  test.runIf(bundler)(
    'a build warns once about each denied file whose every importer is exempt or outside srcDirectory, naming it and its importers',
    async () => {
      const outcome = await result()
      expect({
        reported: about(outcome, allUses).reported,
        warnings: warnings(outcome.unchecked!, allUses),
      }).toEqual({ reported: [], warnings: warnedAbout(allUses, mocked) })
    },
  )

  test.runIf(bundler)(
    'a build with the error behaviour does not fail on them, and warns the same',
    async () => {
      const outcome = await build(bundler!, files, 'error')
      expect({
        reported: about(outcome, allUses).reported,
        warnings: warnings(outcome.unchecked!, allUses),
      }).toEqual({ reported: [], warnings: warnedAbout(allUses, mocked) })
    },
  )

  test.skipIf(bundler)(
    'a dev server reports each denied file only an unchecked importer reaches',
    async () => {
      expect(about(await result(), mocked).reported).toEqual(
        mocked.map(({ denied }) => denied).sort(),
      )
    },
  )
})
