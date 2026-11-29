/** Compile errors checked by file and position only (SPEC G5, §5.7). */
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

const serverOnlyFile = `export const db = { inner: () => 'inner', top: () => 'top' }\n`

const misplacedHandlerBody = 'db.inner()'

export interface MisplacementOptions {
  read?: string
  files?: Record<string, string>
}

/**
 * SPEC J4.6, J4.12: a misplaced `createServerFn` is a compile error at the handler's line or a working module in
 * each environment, never shipped to the client.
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

/** J4.10: a server-only or client-only fn called off its side throws (wording free, SPEC §5.7). */
export const throwsError = expect.toSatisfy(
  (value: unknown) => value instanceof Thrown,
  'a call that throws',
)
