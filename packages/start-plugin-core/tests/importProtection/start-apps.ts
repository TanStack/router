/**
 * Import-protection helpers over a real app. Violations are read as Start's public `onViolation` receives them
 * (SPEC J6.5, J6.6); that each is printed is checked by `expectViolationsAt` / `expectPrinted` (SPEC G5, §5.7).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { expect } from 'vitest'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import {
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import { startDevServer } from '../dev-server'
import { rootRouteFile } from '../request-probe'
import {
  rscDependency,
  rscPluginFactory,
  startPluginFactory,
} from '../start-plugins'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { ImportProtectionOptions, ViolationInfo } from './public-types'
import type { StartDevServerOptions } from '../dev-server'
import type { StartBuild, StartBuildError } from '../build-harness'
import type { PluginOption } from 'vite'

export type { ImportProtectionOptions, ViolationInfo } from './public-types'

export interface Recorded {
  violations: Array<ViolationInfo>
  root: string
  diagnostics?: Array<Diagnostic>
}

export interface Violation {
  environment: 'client' | 'server'
  importer: string
  specifier: string
  resolved?: string
  /** From an entry to the importer (`file[:line:column]`), whichever way `onViolation` listed it. */
  trace: Array<{ at: string; imports?: string }>
}

function relative(root: string, file: string) {
  const name = path.relative(root, file)
  return !path.isAbsolute(file) || name.startsWith('..')
    ? file
    : name.split(path.sep).join('/')
}

const located = (root: string, file: string, line?: number, column?: number) =>
  `${relative(root, file)}${line === undefined ? '' : `:${line}${column === undefined ? '' : `:${column}`}`}`

/** `importProtection` with an `onViolation` that records every violation; the app's own `onViolation` still runs. */
export function violationRecorder(
  importProtection: ImportProtectionOptions = {},
) {
  const violations: Array<ViolationInfo> = []
  const own = importProtection.onViolation
  const onViolation = async (info: Parameters<NonNullable<typeof own>>[0]) => {
    await own?.(info)
    violations.push(info as unknown as ViolationInfo)
  }
  return {
    violations,
    onViolation,
    importProtection: { ...importProtection, onViolation },
  }
}

/** `info.trace` from the entry to the importer: one whose first step is the importer is listed entry last (SPEC J6.5). */
export function traceFromEntry(info: ViolationInfo): ViolationInfo['trace'] {
  const isImporter = (step: ViolationInfo['trace'][number] | undefined) =>
    step !== undefined &&
    step.file.split('?')[0] === info.importer.split('?')[0]
  return isImporter(info.trace[0]) && !isImporter(info.trace.at(-1))
    ? [...info.trace].reverse()
    : info.trace
}

export function violationsOf(recorded: Recorded): Array<Violation> {
  return recorded.violations.map((info) => ({
    environment: info.envType,
    importer: located(
      recorded.root,
      info.importerLoc?.file ?? info.importer,
      info.importerLoc?.line,
      info.importerLoc?.column,
    ),
    specifier: info.specifier,
    ...(info.resolved !== undefined && {
      resolved: relative(recorded.root, info.resolved),
    }),
    trace: traceFromEntry(info).map((step) => ({
      at: located(recorded.root, step.file, step.line, step.column),
      ...(step.specifier !== undefined && { imports: step.specifier }),
    })),
  }))
}

export function reportedViolations(
  recorded: Recorded,
): Array<{ environment: string; importer: string }> {
  return violationsOf(recorded).map(({ environment, importer }) => ({
    environment,
    importer,
  }))
}

export function inEnvironment(
  recorded: Recorded,
  environment: 'client' | 'server',
): Recorded {
  return {
    root: recorded.root,
    violations: recorded.violations.filter(
      (info) => info.envType === environment,
    ),
  }
}

/**
 * A violation a test expects: environment type, the importer's use (`file:line:column`) and the other places it may
 * be reported at (SPEC J6.5), as `file:line`, `file:line:column` or `file`.
 */
export interface ExpectedViolation {
  environment: 'client' | 'server'
  use: string
  also?: Array<string>
}

export const violationLabel = (expected: ExpectedViolation) =>
  `${expected.environment} ${expected.use}`

/** Only a trailing `:line` or `:line:column` is the position, so Rspack's `webpack:/src/a.tsx` keeps its name. */
export function locationParts(location: string): {
  file: string
  line?: string
  column?: string
} {
  const [, file, line, column] = /^(.*?)(?::(\d+))?(?::(\d+))?$/.exec(location)!
  return {
    file: file!,
    ...(line !== undefined && { line }),
    ...(column !== undefined && { column }),
  }
}

/** The app file a location names, without a URL scheme such as Rspack's `webpack:/`. */
export const appFileOf = (location: string) =>
  locationParts(location).file.replace(/^[a-z]+:\/+/, '')

/** Whether `reported` is the place `accepted` names, as far as `accepted` gives line and column. */
export function isAt(reported: string, accepted: string) {
  const { file, line, column } = locationParts(accepted)
  const {
    file: reportedFile,
    line: reportedLine,
    column: reportedColumn,
  } = locationParts(reported)
  return (
    reportedFile === file &&
    (line === undefined
      ? reportedLine === undefined
      : reportedLine === line &&
        (column === undefined || reportedColumn === column))
  )
}

export function relevantViolations(
  recorded: Recorded,
  expected: Array<ExpectedViolation>,
): Array<string> {
  return distinct(
    reportedViolations(recorded).map(({ environment, importer }) => {
      const match = expected.find(
        (violation) =>
          violation.environment === environment &&
          [violation.use, ...(violation.also ?? [])].some((place) =>
            isAt(importer, place),
          ),
      )
      return match ? violationLabel(match) : `${environment} ${importer}`
    }),
  )
}

/**
 * The distinct violations are exactly `expected`, each at one of its places, in any order; with `diagnostics`, each
 * is also printed naming its importer and position (SPEC J6.3).
 */
export function expectViolationsAt(
  recorded: Recorded,
  expected: Array<ExpectedViolation>,
) {
  expect(relevantViolations(recorded, expected).sort()).toEqual(
    expected.map(violationLabel).sort(),
  )
  if (recorded.diagnostics) {
    for (const violation of violationsOf(recorded)) {
      expectPrinted(recorded.diagnostics, recorded.root, violation, [
        'warning',
        'error',
      ])
    }
  }
}

export function reportedImporters(recorded: Recorded): Array<string> {
  return reportedViolations(recorded).map(
    ({ environment, importer }) =>
      `${environment} ${locationParts(importer).file}`,
  )
}

export interface ProtectedDevServerOptions {
  browser?: boolean
  /** Start's `router.entry` (default `src/entry.ts`). */
  router?: string
  plugins?: Array<PluginOption>
  config?: StartDevServerOptions['config']
  /** Vite's full-bundle dev: the client bundle starts at Start's client entry (`server.clientBundle()`). */
  bundledDev?: StartDevServerOptions['bundledDev']
}

export interface ProtectedDevServer extends DevServer {
  violations: Array<ViolationInfo>
}

export async function startProtectedDevServer(
  files: Record<string, string>,
  importProtection: ImportProtectionOptions = {},
  options: ProtectedDevServerOptions = {},
): Promise<ProtectedDevServer> {
  const {
    router = 'src/entry.ts',
    plugins = [],
    config = {},
    bundledDev,
  } = options
  const recorder = violationRecorder(importProtection)
  const hasClientEntry = Object.keys(files).some((file) =>
    /^src\/client\.[cm]?[jt]sx?$/.test(file),
  )
  const server = await startDevServer({
    files: {
      ...(bundledDev &&
        !hasClientEntry && {
          'harness/client-entry.ts': `import ${JSON.stringify(
            `../${bundledDev.entry.replace(/\.[cm]?[jt]sx?$/, '')}`,
          )}\n`,
        }),
      ...files,
    },
    browser: options.browser,
    bundledDev,
    config,
    start: {
      importProtection: recorder.importProtection,
      router: { entry: path.posix.relative('src', router) },
    },
    plugins: bundledDev ? [react(), ...plugins] : plugins,
  })
  return Object.assign(server, { violations: recorder.violations })
}

/**
 * A Vite dev server on a React Start app with RSC enabled, as its `vite.config.ts` does (`@vitejs/plugin-rsc`,
 * `@vitejs/plugin-react`); the server fn provider environment is `rsc`.
 */
export function startRscProtectedDevServer(
  files: Record<string, string>,
): Promise<ProtectedDevServer> {
  return closeAtEnd(async () => {
    const recorder = violationRecorder({})
    const tanstackStart = await startPluginFactory('react')
    const rsc = await rscPluginFactory()
    const server = await createDevServer({
      dir: path.dirname(path.dirname(fileURLToPath(import.meta.url))),
      prefix: '.start-rsc-dev-server-',
      files: {
        'src/router.tsx': `export const getRouter = () => undefined\n`,
        'src/routes/__root.tsx': rootRouteFile('@tanstack/react-router'),
        ...files,
      },
      symlinks: {
        ...workspacePackageLinks([
          '@tanstack/react-start',
          '@tanstack/react-start-rsc',
        ]),
        'node_modules/@vitejs/plugin-rsc': rscDependency('@vitejs/plugin-rsc'),
      },
      config: { appType: 'custom' },
      plugins: [
        tanstackStart({
          rsc: { enabled: true },
          importProtection: recorder.importProtection,
          router: { entry: 'entry.ts' },
        }),
        rsc(),
        react(),
      ],
    })
    return Object.assign(server, { violations: recorder.violations })
  })
}

/**
 * `src/factory.ts` uses its denied imports only inside `createMiddleware().server()`; `src/leak.ts` uses the denied
 * file in a function the client may call. `factoryTail` is appended to the factory module (from line 9).
 */
export const serverFnFactoryApp = (factoryTail = '') => ({
  'src/secret.server.ts': `export const getSecret = () => 'MARK_SECRET'\n`,
  'src/factory.ts': `import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getSecret } from './secret.server'
const mw = createMiddleware({ type: 'function' }).server(({ next }) => {
  const req = getRequest()
  return next({ context: { req, secret: getSecret() } })
})
export const createSecretFn = createServerFn().middleware([mw])
${factoryTail}`,
  'src/usage.ts': `import { createSecretFn } from './factory'
export const fn = createSecretFn().handler(async ({ context }) => context)
`,
  'src/leak.ts': `import { getSecret } from './secret.server'
export const leak = () => getSecret()
`,
  'src/entry.ts': `export { fn } from './usage'
export { leak } from './leak'
`,
})

/** Calls the denied `getRequest()` at the factory's top level, which the client runs (`src/factory.ts:9:24`). */
export const factoryTopLevelCall = `export const request = getRequest()\n`

/** `export *` of a denied module (`src/b.ts`, line 1) and an importer of one of its names (`src/c.ts`): SPEC J6.8. */
export const starReexportApps: Array<{
  name: string
  files: Record<string, string>
  importProtection: ImportProtectionOptions
}> = [
  {
    name: 'a denied file',
    files: {
      'src/secret.server.ts': `export const getRequest = () => 'MARK_SECRET'\n`,
      'src/b.ts': `export * from './secret.server'\n`,
      'src/c.ts': `import { getRequest } from './b'\nexport const v = getRequest\n`,
    },
    importProtection: {},
  },
  {
    name: 'a denied specifier',
    files: {
      'node_modules/denied-sdk/package.json': JSON.stringify({
        name: 'denied-sdk',
        type: 'module',
        exports: './index.js',
      }),
      'node_modules/denied-sdk/index.js': `export const getRequest = () => 'MARK_SECRET'\n`,
      'src/b.ts': `export * from 'denied-sdk'\n`,
      'src/c.ts': `import { getRequest } from './b'\nexport const v = getRequest\n`,
    },
    importProtection: { client: { specifiers: ['denied-sdk'] } },
  },
]

/**
 * A marker violation may be reported at the marker import (`marker`, `file:line`), at the importer's use (`use`) or at
 * a line of the importer's import (`imports`): SPEC J6.5.
 */
export function expectMarkerViolation(
  violation: Violation,
  locations: { marker: string; use: string; imports: Array<string> },
) {
  const markerFile = locationParts(locations.marker).file
  expect(
    [locations.use, ...locations.imports, locations.marker, markerFile].some(
      (place) => isAt(violation.importer, place),
    ),
    `${violation.importer} is at ${locations.use}, ${locations.imports.join(', ')} or ${locations.marker}`,
  ).toBe(true)
}

/** A `severity` diagnostic names the importer of `violation` and its position (SPEC G5, §5.7). */
export function expectPrinted(
  diagnostics: Array<Diagnostic>,
  root: string,
  violation: { importer: string },
  severity: 'warning' | 'error' | Array<'warning' | 'error'>,
) {
  const { file, line, column } = locationParts(violation.importer)
  expectDiagnostic(diagnostics, {
    severity,
    file,
    root,
    ...(line !== undefined && {
      position: { line: Number(line), column: Number(column) },
    }),
  })
}

/**
 * Dev-server warnings or errors naming one of `files`, from `since` (a `server.diagnostics.length` mark) on: for
 * checks that nothing is reported about a module (SPEC §5.7, J6.12).
 */
export function problemsNaming(
  server: Pick<DevServer, 'diagnostics' | 'root'>,
  files: Array<string>,
  since = 0,
): Array<string> {
  const reported = server.diagnostics
    .slice(since)
    .filter(({ severity }) => severity !== 'info') as Array<Diagnostic>
  return [
    ...new Set(
      files.flatMap((file) =>
        findDiagnostics(reported, { file, root: server.root }).map(
          ({ text }) => text,
        ),
      ),
    ),
  ]
}

export function distinct<T>(values: Array<T>): Array<T> {
  return [...new Set(values)]
}

export function locationIn(
  file: string,
  code: string,
  line: number,
  needle: string,
): string {
  const column = code.split('\n')[line - 1]!.indexOf(needle)
  if (column === -1) {
    throw new Error(`${needle} is not on line ${line}`)
  }
  return `${file}:${line}:${column + 1}`
}

export async function rejection(
  promise: Promise<StartBuild>,
): Promise<StartBuildError>
export async function rejection(promise: Promise<unknown>): Promise<Error>
export async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (error) {
    return error as Error
  }
  throw new Error('expected the promise to reject')
}

export function receivedViolations(
  violations: Array<ViolationInfo>,
  root: string,
): Array<string> {
  return distinct(
    reportedViolations({ violations, root }).map(
      ({ environment, importer }) => `${environment} ${importer}`,
    ),
  )
}
