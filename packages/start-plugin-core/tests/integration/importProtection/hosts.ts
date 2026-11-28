/**
 * Glue of the import-protection tests that run an app on
 * a real host: what a dev server or build reports through `onViolation`,
 * and the Rsbuild dev server's SSR output run in Node.
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { buildStart } from '../../build-start'
import { startServerEntryFiles } from '../../dev-server'
import { describeValuePrelude } from '../../importProtection/mock-helpers'
import {
  reportedImporters,
  violationsOf,
} from '../../importProtection/start-apps'
import type { Recorded } from '../../importProtection/start-apps'
import type { startBundlers } from '../../build-harness'
import type { TanStackStartInputConfig } from '../../../src'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

/** A React Start app's `getRouter` over the generated route tree. */
export const routerModule = `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export function getRouter() {
  return createRouter({ routeTree })
}
`

/** A React root route that renders the document. */
export const documentRoot = `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}
`

// ---------------------------------------------------------------------------
// The page app (edits-page.test.ts on Vite, edits-page-rsbuild.test.ts on
// Rsbuild): a Start app a browser opens (Start's default server
// and client entries, the real router over the generated route tree) whose
// index route renders `Widget` on the client only (`ssr: false`).

export const secretServerModule = `export const secret = () => 'MARK_SECRET'\n`

/**
 * `src/widget.tsx` at `step`; `live`: also uses the denied import live
 * (and gives it to the page, `window.liveSecret`).
 */
export const pageWidget = (
  step: number,
  live: boolean,
) => `import { createIsomorphicFn } from '@tanstack/react-start'
import { secret } from './secret.server'
const read = createIsomorphicFn()
  .server(() => secret())
  .client(() => 'MARK_CLIENT_BRANCH')
export function Widget() {
${
  live
    ? `  ;(window as unknown as Record<string, unknown>).liveSecret = secret
  return <p data-testid="widget">{read() + ' ' + String(secret()) + ' step-${step}'}</p>`
    : `  return <p data-testid="widget">{read() + ' step-${step}'}</p>`
}
}
`

export const pageApp = {
  ...startServerEntryFiles,
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
  'src/router.ts': `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
  'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <Scripts />
      </body>
    </html>
  )
}
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Widget } from '../widget'
export const Route = createFileRoute('/')({ ssr: false, component: Widget })
`,
  'src/secret.server.ts': secretServerModule,
  'src/widget.tsx': pageWidget(1, false),
}

/** The steps of the page: allowed, denied (live use), allowed again. */
export const pageSteps = [
  { step: 1, live: false },
  { step: 2, live: true },
  { step: 3, live: false },
] as const

/** What a page step showed and reported. */
export interface PageStepOutcome {
  /** The widget's text. */
  text: string
  /** `window.liveSecret()`, described, when the step uses it. */
  live?: string
  /** Page loads so far (1: no full reload). */
  loads: number
  /** Whether the code the client got for the step contains the secret. */
  servedSecret: boolean
  /** The importers reported for the client since the step's edit. */
  reported: Array<string>
}

/** `window.liveSecret()` of the page, described. */
export const readLiveSecret = (browser: BrowserPage) =>
  browser.page.evaluate<string>(`(() => {
${describeValuePrelude}
return describeValue(window.liveSecret(), 'MARK_SECRET')
})()`)

/**
 * After each step the page shows the edited component through a hot update
 * (no full reload), never the secret, the live use reads a safe mock, and
 * the step reports its violations and only those. `run` runs every step
 * once, shared by the tests.
 */
export function describePageSteps(run: () => Promise<Array<PageStepOutcome>>) {
  describe.each(pageSteps)('step $step (live use: $live)', ({ step, live }) => {
    const outcome = async () => (await run())[step - 1]!

    test('the page shows the edit without a full reload, and never the secret', async () => {
      const { text, loads } = await outcome()
      expect({
        clientBranch: text.includes('MARK_CLIENT_BRANCH'),
        secret: text.includes('MARK_SECRET'),
        loads,
      }).toEqual({ clientBranch: true, secret: false, loads: 1 })
    })

    test('no code the client gets contains the secret', async () => {
      expect((await outcome()).servedSecret).toBe(false)
    })

    if (live) {
      test('the live use reads a safe mock', async () => {
        expect((await outcome()).live).toBe('a safe mock')
      })
    }

    // On main, a server-only import a developer adds to a component while
    // the dev server runs is mocked in the page without any warning.
    test('the step reports its violations, and only those', async () => {
      expect((await outcome()).reported).toEqual(live ? ['src/widget.tsx'] : [])
    })
  })
}

/**
 * The importers of the violations reported for `environment` (`client` or
 * `server`) in `recorded` (what `onViolation` received), each once, sorted.
 */
export function importersIn(
  recorded: Recorded,
  environment: 'client' | 'server',
): Array<string> {
  const prefix = `${environment} `
  return [
    ...new Set(
      reportedImporters(recorded)
        .filter((reported) => reported.startsWith(prefix))
        .map((reported) => reported.slice(prefix.length)),
    ),
  ].sort()
}

/** What `recorded` received from the `since`th violation on. */
export const recordedSince = (recorded: Recorded, since: number): Recorded => ({
  root: recorded.root,
  violations: recorded.violations.slice(since),
})

/**
 * `settle()` on both sides of a turn of the event loop. Rspack's
 * MultiCompiler starts the compile of a dependent environment (Start's
 * `ssr` after `client`) through its queue on the tick after its parent's
 * compile ended, which `settle()` cannot see yet: a write landing while that
 * compile runs is reported late, and a removal never (KNOWN-BUGS.md,
 * upstream issues). Yielding a turn lets the queue start it; the second
 * `settle()` waits for it. Not a timer.
 */
export async function settledAcrossTurn(
  server: Pick<RsbuildDevServer, 'settle'>,
): Promise<void> {
  await server.settle()
  await new Promise<void>((resolve) => setImmediate(resolve))
  await server.settle()
}

/**
 * Explicit output contract of the Node fixture entry: the entry file is
 * `ip-node-entry.cjs`, split chunks get names of their own.
 */
export const ssrNodeOutput = {
  environments: {
    ssr: {
      output: { filename: { js: 'ip-node-entry.cjs' }, distPath: { js: '' } },
      tools: {
        rspack: { output: { chunkFilename: 'ip-node-chunk-[id].cjs' } },
      },
    },
  },
}

/**
 * Load the declared SSR entry from Rsbuild's writeToDisk output with Node.
 * Node owns globals, dependencies, module identity and split chunk loading.
 */
export async function runRsbuildSsr(
  server: Pick<RsbuildDevServer, 'rsbuild' | 'root'>,
  script: string,
): Promise<{ result: unknown } | { error: string }> {
  const config = server.rsbuild.getNormalizedConfig({ environment: 'ssr' })
  const entry = path.resolve(
    server.root,
    config.output.distPath.root,
    'ip-node-entry.cjs',
  )
  const { stdout } = await runNodeProgram(
    `
let outcome
try {
  await import(${JSON.stringify(pathToFileURL(entry).href)})
  outcome = { result: await (async () => {\n${script}\n})() }
} catch (error) {
  outcome = { error: error instanceof Error ? error.message : String(error) }
}
console.log('IP_NODE_RESULT:' + JSON.stringify(outcome))
`,
    { cwd: server.root },
  )
  const result = stdout
    .split('\n')
    .reverse()
    .find((line) => line.startsWith('IP_NODE_RESULT:'))
  if (!result) {
    throw new Error(`Node returned no SSR result: ${stdout}`)
  }
  return JSON.parse(result.slice('IP_NODE_RESULT:'.length)) as
    | { result: unknown }
    | { error: string }
}

/** A server-only module (denied to the client by `importedAs`). */
export const deniedModules = {
  'a denied file': {
    importedAs: './secret.server',
    files: {
      'src/secret.server.ts': `export const secret = () => 'MARK_SECRET'\n`,
    },
  },
  'a server-only-marked module': {
    importedAs: './marked',
    files: {
      'src/marked.ts': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_SECRET'
`,
    },
  },
}

/** A client-only module (denied to the server by its marker). */
export const clientOnlyMarked = {
  'src/marked.ts': `import '@tanstack/react-start/client-only'
export const secret = () => 'MARK_SECRET'
`,
}

/**
 * What a failed build reported, on every channel (a compiler may print the
 * details to the console and fail the build with a short error, SPEC §5.7):
 * the `StartBuildError`'s diagnostics.
 */
export const everyChannel = (error: Error) =>
  (error as Error & { diagnostics?: Array<unknown> }).diagnostics ?? error

/**
 * Builds `files` with `bundler`; what the client gets from `entry.read()`,
 * and what the build reported as a problem on any channel (`warnings`).
 */
export async function clientRead(
  bundler: (typeof startBundlers)[number],
  files: Record<string, string>,
  start: TanStackStartInputConfig,
) {
  const build = await buildStart({
    bundler,
    files,
    entry: 'src/entry.ts',
    start,
  })
  const { client } = build
  const read = (await client.run(`return String(entry.read())`))
    .result as string
  return {
    /** The real module's code is in the client bundle. */
    hasRealCode: client.where('MARK_SECRET') !== 'nowhere',
    /** `entry.read()` ran the real module. */
    ranReal: read === 'MARK_SECRET',
    warnings: problems(build.diagnostics).map(({ text }) => text),
  }
}

/** The distinct violations of `recorded`, by importer file and specifier. */
export const reported = (recorded: Recorded) =>
  [
    ...new Set(
      violationsOf(recorded).map(({ importer, specifier }) =>
        JSON.stringify({ importer: importer.replace(/:.*/, ''), specifier }),
      ),
    ),
  ]
    .map((v) => JSON.parse(v) as { importer: string; specifier: string })
    .sort((x, y) => x.importer.localeCompare(y.importer))

/** The distinct denied files `recorded` reports. */
export const mocked = (recorded: Recorded) =>
  [...new Set(violationsOf(recorded).map(({ specifier }) => specifier))].sort()

/** Calls every use; the values (or `throws`) and the denied modules that ran. */
export const readScript = `const values = {}
for (const [name, use] of Object.entries(globalThis.uses)) {
  try {
    values[name] = String(await use())
  } catch {
    values[name] = 'throws'
  }
}
return { values, loaded: globalThis.loaded ?? [] }`

/** The document app: `routerModule`, `documentRoot`, an empty entry and a React JSX tsconfig. */
export const documentApp = {
  'src/router.tsx': routerModule,
  'src/routes/__root.tsx': documentRoot,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
}

/** URLs of the served modules that contain `marker`. */
export function modulesContaining(
  modules: Record<string, string>,
  marker: string,
) {
  return Object.keys(modules).filter((url) => modules[url]!.includes(marker))
}

export const slug = (name: string) =>
  name
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()

/** A value as text; a mock (a callable, thenable proxy) is never awaited. */
export const textPrelude = `const text = (value: unknown) =>
  typeof value === 'string' ? value : typeof value
`

/** The texts of the elements of `html` with `data-testid` `id`. */
export const texts = (html: string, id: string) =>
  [...html.matchAll(new RegExp(`data-testid="${id}">([^<]*)<`, 'g'))].map(
    (m) => m[1],
  )
