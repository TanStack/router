import { normalizePath } from './identity'
import { SourceText } from './output-builder'

type DiagnosticSeverity = 'error' | 'warning'

export interface Diagnostic {
  severity: DiagnosticSeverity
  message: string
  /** UTF-16 range into the input text, when positioned. */
  range?: { start: number; end: number }
  /** The planner (or 'core' / 'parse') that reported it. */
  by?: string
  /** A stable code for the reason, used by the warning ledger. */
  code?: string
}

/**
 * The warnings a host reported this run: one per (file, reason and
 * wording). Two findings of one reason are two (two declarations kept for
 * one reason); the same finding of a module compiled again (another
 * environment, an edit that leaves it as it is) is not news.
 */
export class WarningLedger {
  private readonly seen = new Set<string>()

  /** Whether `d` is new for `path` this run (and records it). */
  once(path: string, d: { code?: string; message: string }): boolean {
    const key = `${path}\u0000${d.code ?? ''}\u0000${d.message}`
    if (this.seen.has(key)) {
      return false
    }
    this.seen.add(key)
    return true
  }

  reset(): void {
    this.seen.clear()
  }
}

/** A diagnostic's position: 1-based line, 0-based column (every ECMAScript line terminator counts). */
export interface DiagnosticPosition {
  line: number
  column: number
}

/**
 * How every message names a file (router, Start, import protection): its
 * path relative to the project root, `/`-separated, without `./`
 * (`src/routes/a.tsx`); a file outside the root by its absolute path.
 */
export function displayPath(path: string, root: string | undefined): string {
  const file = normalizePath(path)
  if (root === undefined || root === '') {
    return file
  }
  const base = normalizePath(root).replace(/\/+$/, '')
  return file.startsWith(`${base}/`) ? file.slice(base.length + 1) : file
}

/**
 * The one position of a message whose host prints none of its own (a Vite
 * build's warnings, any Vite message: `loc` is 0-based there), appended to
 * it: ` (src/routes/a.tsx:3:7)`, 1-based line and column.
 */
export function positionSuffix(file: string, at: DiagnosticPosition): string {
  return ` (${file}:${at.line}:${at.column + 1})`
}

/** Where a host reports: an error fails the module (a sink may throw), a warning is printed. */
export interface DiagnosticSink {
  error: (d: Diagnostic, at: DiagnosticPosition | undefined) => void
  /**
   * A warning the run reports now: each once per (file, reason and wording)
   * per run. Absent for a host that decides which warnings a build reports
   * itself, later, from what `found` gave it: no ledger is consulted.
   */
  warn?: (d: Diagnostic, at: DiagnosticPosition | undefined) => void
  /**
   * Every warning the compile found, before the once-per-run rule: what a
   * host that restores modules without compiling them records (a module's
   * record is its latest compile's).
   */
  found?: (d: Diagnostic, at: DiagnosticPosition | undefined) => void
}

/**
 * Reports a compile's diagnostics with every host's policy: the errors
 * first, from every compile that produces them; then each warning once per
 * (file, reason and wording) per run (`ledger`). A parse failure's
 * diagnostics (they come alone) are the compiler's to word: `parse` turns
 * each into the diagnostic to report, or null to leave the module as it is.
 */
export function reportCompileDiagnostics(
  diagnostics: ReadonlyArray<Diagnostic>,
  file: string,
  code: string,
  ledger: Pick<WarningLedger, 'once'>,
  sink: DiagnosticSink,
  parse: (d: Diagnostic) => Diagnostic | null,
): void {
  if (diagnostics.length === 0) {
    return
  }
  let source: SourceText | null = null
  const at = (d: Diagnostic): DiagnosticPosition | undefined => {
    if (!d.range) {
      return undefined
    }
    source ??= new SourceText(code)
    const { line, column } = source.locate(d.range.start)
    return { line: line + 1, column }
  }
  const reported: Array<Diagnostic> = []
  for (const d of diagnostics) {
    const r = d.by === 'parse' ? parse(d) : d
    if (r) {
      reported.push(r)
    }
  }
  for (const d of reported) {
    if (d.severity === 'error') {
      sink.error(d, at(d))
    }
  }
  for (const d of reported) {
    if (d.severity === 'error') {
      continue
    }
    const position = at(d)
    sink.found?.(d, position)
    if (sink.warn && ledger.once(file, d)) {
      sink.warn(d, position)
    }
  }
}
