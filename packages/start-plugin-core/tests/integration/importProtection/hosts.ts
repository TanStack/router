// Shared apps and readers of the import-protection tests that run an app on a real host.
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { runNodeProgram } from '@tanstack/compiler-test-utils/run-node'
import { buildStart } from '../../build-start'
import { startServerEntryFiles } from '../../dev-server'
import { documentRootFile, routerFile } from '../../request-probe'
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

export const routerModule = routerFile('@tanstack/react-router')
export const documentRoot = documentRootFile

export const secretServerModule = `export const secret = () => 'MARK_SECRET'\n`

/** `src/widget.tsx` at `step`; `live`: also uses the denied import live, as `window.liveSecret`. */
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

/** A Start app a browser opens; its index route renders `Widget` on the client only. */
export const pageApp = {
  ...startServerEntryFiles,
  'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
  'src/router.ts': routerModule,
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

export const pageSteps = [
  { step: 1, live: false },
  { step: 2, live: true },
  { step: 3, live: false },
] as const

export interface PageStepOutcome {
  text: string
  live?: string
  /** Page loads so far (1: no full reload). */
  loads: number
  servedSecret: boolean
  reported: Array<string>
}

export const readLiveSecret = (browser: BrowserPage) =>
  browser.page.evaluate<string>(`(() => {
${describeValuePrelude}
return describeValue(window.liveSecret(), 'MARK_SECRET')
})()`)

/** The tests of each page step (SPEC J6.13, G10); `run` runs every step once. */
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

    // Main bug: a server-only import added by an edit is mocked without a warning (KNOWN-BUGS.md).
    test('the step reports its violations, and only those', async () => {
      expect((await outcome()).reported).toEqual(live ? ['src/widget.tsx'] : [])
    })
  })
}

/** The importers reported for `environment` in `recorded`, each once, sorted. */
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

export const recordedSince = (recorded: Recorded, since: number): Recorded => ({
  root: recorded.root,
  violations: recorded.violations.slice(since),
})

/**
 * `settle()` on both sides of a turn of the event loop: Rspack's MultiCompiler starts the
 * dependent `ssr` compile on the tick after `client`'s ended, which `settle()` cannot see yet.
 */
export async function settledAcrossTurn(
  server: Pick<RsbuildDevServer, 'settle'>,
): Promise<void> {
  await server.settle()
  await new Promise<void>((resolve) => setImmediate(resolve))
  await server.settle()
}

/** The SSR output `runRsbuildSsr` loads: `ip-node-entry.cjs`, chunks named apart. */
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

/** Runs `script` after importing the SSR entry of Rsbuild's written output, in Node. */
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

export const deniedModules = {
  'a denied file': {
    importedAs: './secret.server',
    files: {
      'src/secret.server.ts': secretServerModule,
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

export const clientOnlyMarked = {
  'src/marked.ts': `import '@tanstack/react-start/client-only'
export const secret = () => 'MARK_SECRET'
`,
}

/** What a failed build reported on every channel: the `StartBuildError`'s diagnostics (SPEC §5.7). */
export const everyChannel = (error: Error) =>
  (error as Error & { diagnostics?: Array<unknown> }).diagnostics ?? error

/** Builds `files`: what the client gets from `entry.read()`, and the problems reported. */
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
    hasRealCode: client.where('MARK_SECRET') !== 'nowhere',
    ranReal: read === 'MARK_SECRET',
    warnings: problems(build.diagnostics).map(({ text }) => text),
  }
}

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

export const documentApp = {
  'src/router.tsx': routerModule,
  'src/routes/__root.tsx': documentRoot,
  'src/entry.ts': `export {}\n`,
  'tsconfig.json': JSON.stringify({ compilerOptions: { jsx: 'react-jsx' } }),
}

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

export const texts = (html: string, id: string) =>
  [...html.matchAll(new RegExp(`data-testid="${id}">([^<]*)<`, 'g'))].map(
    (m) => m[1],
  )

/** Whether an output file holds `canary`, as text or inside a `data:` URL (base64 or URI-encoded). */
export async function emitsCanary(
  dir: string,
  canary = 'CANARY_DENIED_TEXT',
): Promise<boolean> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue
    }
    const text = await readFile(
      path.join(entry.parentPath, entry.name),
      'latin1',
    )
    const inlined = [...text.matchAll(/data:[^,"'`\s]*,[^"'`\s)]*/g)].map(
      ([url]) => {
        const [head, body] = [
          url.slice(0, url.indexOf(',')),
          url.slice(url.indexOf(',') + 1),
        ]
        return head.endsWith(';base64')
          ? Buffer.from(body, 'base64').toString('latin1')
          : decodeURIComponent(body)
      },
    )
    if ([text, ...inlined].some((t) => t.includes(canary))) {
      return true
    }
  }
  return false
}
