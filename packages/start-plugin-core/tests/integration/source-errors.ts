/**
 * Judges a failed build's diagnostic (SPEC G5, §5.7: file and position only),
 * reading every channel of a `StartBuildError`.
 */
import { expect } from 'vitest'
import {
  diagnosticPosition,
  diagnosticsOf,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'

function diagnosticsOfFailure(error: unknown): Array<Diagnostic> {
  const carried = (error as { diagnostics?: unknown } | null)?.diagnostics
  if (Array.isArray(carried)) {
    return (carried as Array<Diagnostic>).filter(
      ({ severity }) => severity !== 'info',
    )
  }
  return diagnosticsOf(error)
}

export function expectSourceError(
  error: unknown,
  expected: {
    sites: Array<{ file: string; source: string; at: string | undefined }>
  },
) {
  const diagnostics = diagnosticsOfFailure(error)
  const reported = expected.sites.some(
    (site) =>
      findDiagnostics(diagnostics, {
        file: site.file,
        ...(site.at !== undefined && {
          position: { line: diagnosticPosition(site.source, site.at).line },
        }),
      }).length > 0,
  )
  expect(
    reported,
    `a diagnostic at ${expected.sites.map((site) => `${site.file} (${site.at ?? 'any position'})`).join(' or ')}:\n${diagnostics.map((diagnostic) => diagnostic.text).join('\n---\n')}`,
  ).toBe(true)
}
