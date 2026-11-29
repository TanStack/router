/**
 * Where each channel (Vite dev in mock mode; Rsbuild dev and builds in error
 * mode) reports `src/a.tsx`'s import of the denied `src/secret.server.ts`.
 */
import { expect } from 'vitest'
import {
  findDiagnostics,
  mentionsFile,
} from '@tanstack/compiler-test-utils/diagnostics'
import { buildStart } from '../../build-start'
import { startRsbuildDevServer } from '../../rsbuild-dev-server'
import {
  appFileOf,
  distinct,
  isAt,
  locationIn,
  locationParts,
  reportedViolations,
  startProtectedDevServer,
  violationRecorder,
} from '../../importProtection/start-apps'
import type { Recorded } from '../../importProtection/start-apps'
import type { StartBuildError } from '../../build-harness'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'

export type Channel =
  | 'vite dev'
  | 'rsbuild dev'
  | 'vite build'
  | 'rsbuild build'

const secretServerModule = `export const eq = () => 1
export const secret = () => 'secret'
export default function Secret() {
  return 'secret'
}
`

async function reportsOf(
  channel: Channel,
  files: Record<string, string>,
  { sourcemap = false }: { sourcemap?: boolean },
): Promise<{
  output: Recorded
  diagnostics: Array<Diagnostic>
  failed: boolean
}> {
  if (channel === 'vite dev') {
    const server = await startProtectedDevServer(files)
    await server.load('/src/entry.ts')
    return { output: server, diagnostics: [], failed: false }
  }
  if (channel === 'rsbuild dev') {
    const recorder = violationRecorder({ behavior: 'error' })
    const server = await startRsbuildDevServer({
      files,
      importProtection: recorder.importProtection,
      config: { output: { sourceMap: { js: 'cheap-module-source-map' } } },
    })
    return {
      output: { root: server.root, violations: recorder.violations },
      diagnostics: server.diagnostics,
      failed: false,
    }
  }
  const bundler = channel === 'vite build' ? 'vite' : 'rsbuild'
  return buildStart({
    bundler,
    files,
    entry: 'src/entry.ts',
    sourcemap,
  }).then(
    (build) => ({
      output: build,
      diagnostics: build.diagnostics,
      failed: false,
    }),
    (error: StartBuildError) => {
      if (reportedViolations(error).length === 0) {
        throw error
      }
      return { output: error, diagnostics: error.diagnostics, failed: true }
    },
  )
}

/** The importer locations reported for an app whose `src/a.tsx` is `code`. */
export async function reportedLocations(
  channel: Channel,
  code: string,
  options: { sourcemap?: boolean } = {},
): Promise<Array<string>> {
  const { output, diagnostics } = await reportsOf(
    channel,
    {
      'src/secret.server.ts': secretServerModule,
      'src/a.tsx': code,
      'src/entry.ts': `export * from './a'\n`,
    },
    options,
  )
  expectNoOtherErrors({ ...output, diagnostics })
  return distinct(reportedViolations(output).map((report) => report.importer))
}

export const caseFile = (name: string) => `src/${name}/a.tsx`

/** `reportedLocations` of several cases in one app, each `src/<name>/a.tsx` with its own denied file. */
export async function reportedLocationsOfCases(
  channel: Channel,
  codes: Record<string, string>,
): Promise<{
  of: (name: string) => Array<string>
  otherErrors: Array<string>
  files: Array<string>
  importers: Array<string>
  failed: boolean
}> {
  const names = Object.keys(codes)
  const { output, diagnostics, failed } = await reportsOf(
    channel,
    {
      ...Object.fromEntries(
        names.flatMap((name) => [
          [caseFile(name), codes[name]!],
          [`src/${name}/secret.server.ts`, secretServerModule],
        ]),
      ),
      'src/entry.ts': names
        .map((name) => `export * as ${name} from './${name}/a'\n`)
        .join(''),
    },
    {},
  )
  const importers = distinct(
    reportedViolations(output).map((report) => report.importer),
  )
  const fileOf = (importer: string) =>
    locationParts(importer.replace(/^[a-z]+:\/+/, '')).file
  return {
    of: (name) =>
      importers.filter((importer) => fileOf(importer) === caseFile(name)),
    otherErrors: otherErrorsOf({ ...output, diagnostics }, names.map(caseFile)),
    files: distinct(importers.map(fileOf)).sort(),
    importers,
    failed,
  }
}

/** Fails on an error that names no reported importer's file (SPEC §5.7, J6.12). */
export function expectNoOtherErrors(
  output: Recorded & {
    diagnostics: Array<{ severity: string; text: string }>
  },
) {
  expect(otherErrorsOf(output)).toEqual([])
}

/** Errors naming no reported importer's file, or naming one of `importerFiles` nothing was reported for. */
export function otherErrorsOf(
  output: Recorded & {
    diagnostics: Array<{ severity: string; text: string }>
  },
  importerFiles: Array<string> = [],
): Array<string> {
  const reported = distinct(
    reportedViolations(output).map(({ importer }) => appFileOf(importer)),
  )
  const unreported = importerFiles.filter((file) => !reported.includes(file))
  const names = (text: string, file: string) =>
    mentionsFile(text, file, { root: output.root })
  return findDiagnostics(output.diagnostics, { severity: 'error' })
    .filter(
      ({ text }) =>
        !reported.some((file) => names(text, file)) ||
        unreported.some((file) => names(text, file)),
    )
    .map(({ text }) => text)
}

export const channels: Array<Channel> = [
  'vite dev',
  'rsbuild dev',
  'vite build',
  'rsbuild build',
]

/** Fails unless one violation is reported, at one of `places` (`file:line[:column]`, SPEC J6.5). */
export function expectRelevantLocation(
  reported: Array<string>,
  places: Array<string>,
) {
  expect(reported).toHaveLength(1)
  const at = reported[0]!.replace(/^[a-z]+:\/+/, '')
  expect(
    places.some((place) => isAt(at, place)),
    `${reported[0]} is one of ${places.join(', ')}`,
  ).toBe(true)
}

/** `src/a.tsx:line:column` of the first `needle` on `line` of `code`. */
export const at = (code: string, line: number, needle: string) =>
  locationIn('src/a.tsx', code, line, needle)
