/**
 * Compile errors checked by file and position only (SPEC G5, §5.7), and the
 * misplaced-server-fn check. Re-exported by `regression-helpers.ts`.
 */
import { expect } from 'vitest'
import {
  diagnosticPosition,
  diagnosticsOf,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import {
  CompileFailure,
  Thrown,
  callFromClient,
  callOnServer,
  compileError,
  moduleFile,
} from './regression-helpers'
import type { StartCase, StartHost } from './start-host'

/**
 * Asserts that `error` is a compile error naming the module's file and,
 * unless `at` is `undefined`, the line of `at` (first occurrence in `source`,
 * or a 1-based line), plus its column with `column` (SPEC G5).
 */
export function expectCompileError(
  error: unknown,
  expected: {
    source: string
    at: string | number | undefined
    /** Also require the column of `at` (a string). */
    column?: boolean
  },
) {
  expect(error, 'a compile error').toBeInstanceOf(Error)
  const candidates =
    error instanceof CompileFailure
      ? [...diagnosticsOf(error.error), ...error.reported]
      : diagnosticsOf(error)
  const position =
    expected.at === undefined
      ? undefined
      : typeof expected.at === 'number'
        ? { line: expected.at }
        : expected.column
          ? diagnosticPosition(expected.source, expected.at)
          : { line: diagnosticPosition(expected.source, expected.at).line }
  expectDiagnostic(candidates, {
    ...(error instanceof CompileFailure && { file: error.file }),
    ...(position && { position }),
  })
}

/**
 * The client keeps the `<Hydrate>` children of `source` in place (SPEC J5.5):
 * one warning at `at`, and `chunks` split boundaries (a nested one may still
 * split).
 */
export async function expectNotSplit(
  startCase: StartCase,
  source: string,
  at: string,
  chunks = 0,
) {
  const mark = startCase.diagnostics().length
  const served = await startCase.served(moduleFile, 'client')
  // (the host's channel also carries what other cases compiled meanwhile)
  expectDiagnostic(startCase.diagnostics().slice(mark), {
    severity: 'warning',
    file: startCase.file(moduleFile),
    position: diagnosticPosition(source, at),
    times: 1,
  })
  expect(new Set(served.match(/\?tss-hydrate=[^"'&]+/g)).size).toBe(chunks)
}

/** Server-only module the server fns of the misplacement tests read. */
export const serverOnlyModule = './db.server'

const serverOnlyFile = `export const db = { inner: () => 'inner', top: () => 'top' }\n`

const misplacedHandlerBody = 'db.inner()'

export interface MisplacementOptions {
  /** The misplaced server fn, an expression of `module` (e.g. `module.make()`). */
  read?: string
  /** Other case files, by path relative to the case directory. */
  files?: Record<string, string>
}

/**
 * A misplaced `createServerFn` (handler reads `db.inner()` of
 * `serverOnlyModule`) is supported or rejected, never shipped to the client
 * (SPEC J4.6, J4.12). Each environment on its own either reports a compile
 * error at the handler's line, or serves a working module; with `read`, calls
 * from the client and from server code both reach the handler.
 */
export async function expectNoClientHandler(
  host: StartHost,
  code: string,
  options: MisplacementOptions = {},
) {
  const startCase = await host.case({
    'db.server.ts': serverOnlyFile,
    ...options.files,
    'module.tsx': code,
  })
  const served: Partial<Record<'client' | 'ssr', string>> = {}
  for (const environment of ['client', 'ssr'] as const) {
    const failure = await compileError(startCase, environment)
    if (failure) {
      expectCompileError(failure, { source: code, at: misplacedHandlerBody })
    } else {
      served[environment] = await startCase.served('module.tsx', environment)
    }
  }
  if (served.client !== undefined) {
    expectNotLoaded(await startCase.loads(), [serverOnlyModule])
    expect(served.client, 'client').not.toContain(misplacedHandlerBody)
    const run = await startCase.client('return true')
    expect(run.errors, 'client page errors').toEqual([])
  }
  if (served.ssr !== undefined) {
    await startCase.ssr()
  }
  if (options.read !== undefined) {
    if (served.client !== undefined && served.ssr !== undefined) {
      expect(
        await callFromClient(startCase, options.read),
        'the handler a client call reaches',
      ).toBe('inner')
    }
    if (served.ssr !== undefined) {
      expect(
        await callOnServer(startCase, options.read),
        'the handler a server call runs',
      ).toBe('inner')
    }
  }
}

/**
 * What `settle` gives for a server-only fn called off the server or a
 * client-only fn called off the client (J4.10): a call that throws, wording
 * not checked (SPEC §5.7). An asymmetric matcher.
 */
export const throwsError = expect.toSatisfy(
  (value: unknown) => value instanceof Thrown,
  'a call that throws',
)
