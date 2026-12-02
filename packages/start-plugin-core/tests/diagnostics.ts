/** Compile errors checked by file and position only (SPEC G5, §5.7). */
import { expect } from 'vitest'
import {
  diagnosticPosition,
  diagnosticsOf,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { CompileFailure, Thrown, moduleFile } from './regression-helpers'
import type { StartCase } from './start-host'

/** A compile error naming the module's file and, unless `at` is `undefined`, the line of `at` (SPEC G5). */
export function expectCompileError(
  error: unknown,
  expected: {
    source: string
    at: string | number | undefined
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

/** SPEC J5.5: the client keeps `<Hydrate>` children in place: one warning at `at`, `chunks` boundaries. */
export async function expectNotSplit(
  startCase: StartCase,
  source: string,
  at: string,
  chunks = 0,
) {
  const mark = startCase.diagnostics().length
  const served = await startCase.served(moduleFile, 'client')
  // the channel also carries other cases' compiles
  expectDiagnostic(startCase.diagnostics().slice(mark), {
    severity: 'warning',
    file: startCase.file(moduleFile),
    position: diagnosticPosition(source, at),
    times: 1,
  })
  expect(new Set(served.match(/\?tss-hydrate=[^"'&]+/g)).size).toBe(chunks)
}

export const serverOnlyModule = './db.server'

/** J4.10: a server-only or client-only fn called off its side throws (wording free, SPEC §5.7). */
export const throwsError = expect.toSatisfy(
  (value: unknown) => value instanceof Thrown,
  'a call that throws',
)
