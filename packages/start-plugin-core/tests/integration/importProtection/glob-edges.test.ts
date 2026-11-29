// Imports the bundler expands from a pattern are edges too (SPEC J6.1): `import.meta.glob`,
// `import.meta.webpackContext` and template-literal `import()`, each matching only a `*.server.ts`
// file. A build reports each importer, a dev server the denied file (no importer recorded yet).
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../../build-harness'
import { buildStart } from '../../build-start'
import {
  rejection,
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

const compileTimeout = 60_000

const recording = (name: string, value: string) =>
  `;((globalThis as any).loaded ??= []).push('${name}')
export const ${name} = () => '${value}'
`

const deniedOf: Record<string, string> = {
  eager: 'src/globbed/eager.server.ts',
  lazy: 'src/globbed/lazy.server.ts',
  template: 'src/dyn/template.server.ts',
}
const deniedAt = (name: string) => deniedOf[name]!

const denied = {
  'src/globbed/eager.server.ts': recording('eager', 'MARK_EAGER'),
  'src/globbed/lazy.server.ts': recording('lazy', 'MARK_LAZY'),
  'src/dyn/template.server.ts': recording('template', 'MARK_TEMPLATE'),
}

const template = `${textPrelude}export default (name = 'template') =>
  import(\`../dyn/\${name}.server.ts\`).then((m) => [text(m.template())])
`

const appOf = (uses: Record<string, string>) => ({
  ...denied,
  ...Object.fromEntries(
    Object.entries(uses).map(([name, code]) => [`src/uses/${name}.ts`, code]),
  ),
  'src/entry.ts': `${Object.keys(uses)
    .map((name) => `import ${name} from './uses/${name}'`)
    .join('\n')}
;(globalThis as any).uses = { ${Object.keys(uses).join(', ')} }
`,
  'src/router.ts': `import './entry'
export const getRouter = () => undefined
`,
})

const viteApp = appOf({
  eager: `${textPrelude}const modules = import.meta.glob('../globbed/eager*.ts', { eager: true })
export default () => Object.values(modules).map((m: any) => text(m.eager()))
`,
  lazy: `${textPrelude}const modules = import.meta.glob('../globbed/lazy*.ts')
export default () =>
  Promise.all(
    Object.values(modules).map((load) => load().then((m: any) => text(m.lazy()))),
  )
`,
  template,
})

const rsbuildApp = appOf({
  eager: `${textPrelude}const context = import.meta.webpackContext('../globbed', { recursive: false, regExp: /eager[^/]*\\.ts$/ })
export default () => context.keys().map((key) => text(context(key).eager()))
`,
  template,
})

interface Read {
  values: Record<string, string>
  loaded: Array<string>
}

interface Outcome {
  /** The uses whose denied module ran or gave its value in the client. */
  leaked: Array<string>
  reported: Array<string>
}

function outcome(read: Read, recorded: Recorded): Outcome {
  return {
    leaked: Object.entries(read.values)
      .filter(
        ([name, value]) =>
          read.loaded.includes(name) || value.includes('MARK_'),
      )
      .map(([name]) => name),
    reported: importersIn(recorded, 'client'),
  }
}

const importProtection = { behavior: 'mock', mockAccess: 'off' } as const

const appFor = (bundler: (typeof startBundlers)[number]) =>
  bundler === 'vite'
    ? { files: viteApp, uses: ['eager', 'lazy', 'template'] }
    : { files: rsbuildApp, uses: ['eager', 'template'] }

async function hostBuild(
  bundler: (typeof startBundlers)[number],
): Promise<Outcome> {
  const build = await buildStart({
    bundler,
    files: appFor(bundler).files,
    entry: 'src/entry.ts',
    start: { importProtection },
  })
  const { result } = await build.client.run(readScript)
  return outcome(result as Read, build)
}

async function viteDev(): Promise<Outcome> {
  const recorder = violationRecorder({ mockAccess: 'off' })
  const server = await startDevServer({
    browser: true,
    start: { importProtection: recorder.importProtection },
    files: viteApp,
  })
  const { result } = await runViteClient(server, '/src/router.ts', readScript)
  await server.idle()
  return outcome(result as Read, { root: server.root, ...recorder })
}

/** Full-bundle dev: a use leaked when the client bundle holds its denied module's code. */
async function viteBundledDev(): Promise<Outcome> {
  const server = await startProtectedDevServer(
    viteApp,
    { mockAccess: 'off' },
    { router: 'src/router.ts', bundledDev: { entry: 'src/router.ts' } },
  )
  const bundle = Object.values(await server.clientBundle()).join('\n')
  return {
    leaked: appFor('vite').uses.filter((name) =>
      bundle.includes(`MARK_${name.toUpperCase()}`),
    ),
    reported: importersIn(server, 'client'),
  }
}

async function rsbuildDev(): Promise<Outcome> {
  const recorder = violationRecorder({ mockAccess: 'off' })
  const server = await startRsbuildStartDevServer({
    compileTimeout,
    browser: true,
    hmr: false,
    files: rsbuildApp,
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

const importerOf = (name: string) => `src/uses/${name}.ts`
const vite = appFor('vite').uses
const rsbuild = appFor('rsbuild').uses
const hosts = [
  {
    name: 'vite build',
    run: () => hostBuild('vite'),
    uses: vite,
    reportedAs: importerOf,
  },
  { name: 'vite dev', run: viteDev, uses: vite, reportedAs: deniedAt },
  {
    name: 'vite bundledDev',
    run: viteBundledDev,
    uses: vite,
    reportedAs: deniedAt,
  },
  {
    name: 'rsbuild build',
    run: () => hostBuild('rsbuild'),
    uses: rsbuild,
    reportedAs: importerOf,
  },
  { name: 'rsbuild dev', run: rsbuildDev, uses: rsbuild, reportedAs: deniedAt },
]

describe.each(hosts)('$name', ({ run, uses, reportedAs }) => {
  let ran: Promise<Outcome> | undefined
  const result = () => (ran ??= run())

  test('the client never runs a denied module', async () => {
    expect((await result()).leaked).toEqual([])
  })

  // Main reports these in vite build only.
  test('each denied import is reported', async () => {
    expect((await result()).reported).toEqual(uses.map(reportedAs).sort())
  })
})

describe.each(startBundlers)('%s build verdicts', (bundler) => {
  const { files, uses } = appFor(bundler)

  test('with the error behaviour (the default), the build fails naming each importer', async () => {
    const error = await rejection(
      buildStart({
        bundler,
        files,
        entry: 'src/entry.ts',
        start: { importProtection: { behavior: 'error' } },
      }),
    )
    expect(importersIn(error, 'client')).toEqual(uses.map(importerOf))
  })

  test('allowImport gives the client the real module', async () => {
    const build = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
      start: {
        importProtection: { ...importProtection, allowImport: () => true },
      },
    })
    const { result: read } = await build.client.run(readScript)
    expect((read as Read).values).toEqual(
      Object.fromEntries(
        uses.map((name) => [name, `MARK_${name.toUpperCase()}`]),
      ),
    )
  })
})
