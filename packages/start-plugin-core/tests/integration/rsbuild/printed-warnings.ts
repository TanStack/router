import {
  diagnosticsOf,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import type { Diagnostic } from '@tanstack/compiler-test-utils/diagnostics'
import type { RsbuildPlugin, Rspack } from '@rsbuild/core'

/** The warnings of each report Rsbuild prints (per build, watch rebuild and dev compile). */
export function printedWarnings() {
  return printedReports('warning')
}

/** The errors of each report Rsbuild prints (`printedWarnings`). */
export function printedErrors() {
  return printedReports('error')
}

function printedReports(severity: 'warning' | 'error') {
  const reports: Array<Array<Diagnostic>> = []
  const kind = severity === 'warning' ? 'warnings' : 'errors'
  const record = (stats: Rspack.Stats | Rspack.MultiStats) => {
    const all = 'stats' in stats ? stats.stats : [stats]
    reports.push(
      all.flatMap((one) =>
        diagnosticsOf(
          one.toJson({ all: false, [kind]: true })[kind] ?? [],
          severity,
        ),
      ),
    )
  }
  const plugin: RsbuildPlugin = {
    name: `test:printed-${kind}`,
    setup(api) {
      api.onAfterBuild(({ stats }) => stats && record(stats))
      api.onDevCompileDone(({ stats }) => record(stats))
    },
  }
  const counts = (root: string, file: string): Array<number> =>
    reports.map(
      (report) => findDiagnostics(report, { severity, file, root }).length,
    )
  return { plugin, reports, counts }
}
