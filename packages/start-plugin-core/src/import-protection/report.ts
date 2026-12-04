/**
 * Dev reporting: a violation is decided when its
 * importer is compiled (`onViolation` was told); the report is printed
 * once the bundler's graph knows how the importer is reached, so its trace
 * is a real chain from an entry. No microtask polling: one yielding timer
 * for the whole queue (0, 10, 50, 100, 250, 500, 1000 ms…), a report whose
 * importer the graph still does not know after 2 s is printed with
 * the trace the graph has. Hosts with a completion event (Rspack
 * `finishModules`) call `flush(true)` instead.
 */
import { formatViolation } from './trace'
import { dedupeKey } from './violations'
import type { ImportProtectionConfig } from './config'
import type { EdgeViolation, ReportedInfo } from './violations'
import type { ReportContext } from './trace'

export interface DevReport {
  violation: EdgeViolation
  info: ReportedInfo
}

export interface ReportSink {
  /** Prints a formatted report (a warning: dev `error` violations fail the transform instead). */
  warn: (message: string, report: DevReport) => void
}

export interface DevReporterOptions {
  config: ImportProtectionConfig
  /** How reports are formatted (`formatViolation`). */
  report: ReportContext
  sink: ReportSink
  /** Whether the graph knows how `importerId` is reached (it has importers or is an entry). */
  reachable: (importerId: string) => boolean
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (timer: unknown) => void
}

const DELAYS = [0, 10, 50, 100, 250, 500, 1000]
/** Longest wait for the graph, from enqueue (ms). */
const MAX_WAIT = 2000

export class DevReporter {
  private queue: Array<DevReport & { at: number }> = []
  private printed = new Set<string>()
  private timer: unknown = null
  private attempt = 0
  private closed = false
  private readonly setTimer: (fn: () => void, ms: number) => unknown
  private readonly clearTimer: (timer: unknown) => void

  constructor(private readonly opts: DevReporterOptions) {
    this.setTimer =
      opts.setTimer ??
      ((fn, ms) => {
        const t = setTimeout(fn, ms)
        ;(t as { unref?: () => void }).unref?.()
        return t
      })
    this.clearTimer =
      opts.clearTimer ??
      ((t) => clearTimeout(t as ReturnType<typeof setTimeout>))
  }

  /** A reporter with a queue of its own that prints through this one's sink, each report once per session between them. */
  fork(reachable: DevReporterOptions['reachable']): DevReporter {
    const fork = new DevReporter({ ...this.opts, reachable })
    fork.printed = this.printed
    return fork
  }

  /**
   * Queues the report of a violation decided now. `log: 'once'` prints each
   * logical edge once per session; `'always'` every time its importer is
   * compiled (each call).
   */
  enqueue(report: DevReport): void {
    if (this.closed) {
      return
    }
    if (
      this.opts.config.log === 'once' &&
      this.printed.has(dedupeKey(report.violation))
    ) {
      return
    }
    this.queue.push({ ...report, at: Date.now() })
    this.schedule(true)
  }

  /** Prints every report whose importer is reachable (all of them with `force`). */
  flush(force = false): void {
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    const keep: typeof this.queue = []
    const now = Date.now()
    for (const r of this.queue) {
      if (
        !force &&
        !this.opts.reachable(r.violation.importerId) &&
        now - r.at < MAX_WAIT
      ) {
        keep.push(r)
        continue
      }
      if (this.opts.config.log === 'once') {
        // (printed, not queued, counts: a queue that never flushes, an
        // aborted worker's fork, takes no report from another)
        const key = dedupeKey(r.violation)
        if (this.printed.has(key)) {
          continue
        }
        this.printed.add(key)
      }
      this.opts.sink.warn(
        formatViolation(r.violation, r.info, this.opts.report),
        r,
      )
    }
    this.queue = keep
    if (keep.length > 0) {
      this.schedule(false)
    } else {
      this.attempt = 0
    }
  }

  /** Drops the queued reports (a compilation starting over: they were its predecessor's); what was printed stays printed. */
  discard(): void {
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    this.queue = []
  }

  close(): void {
    this.closed = true
    if (this.timer !== null) {
      this.clearTimer(this.timer)
      this.timer = null
    }
    this.queue = []
  }

  /** Arms the timer: a fresh report starts the backoff over, no wait outlasts the oldest report's `MAX_WAIT`. */
  private schedule(fresh: boolean): void {
    if (this.closed) {
      return
    }
    if (fresh) {
      if (this.timer !== null) {
        this.clearTimer(this.timer)
      }
      this.attempt = 0
    }
    const oldest = this.queue[0]!.at
    const delay = Math.max(
      0,
      Math.min(
        DELAYS[Math.min(this.attempt, DELAYS.length - 1)]!,
        oldest + MAX_WAIT - Date.now(),
      ),
    )
    this.attempt++
    this.timer = this.setTimer(() => {
      this.timer = null
      this.flush()
    }, delay)
  }
}

/**
 * The error dev `error` violations fail their importer's transform with: the
 * reports, without the frames of the code that made it (the reports say all
 * there is). `id`: the importer's file. No `loc`: the report names the
 * first one's position, 1-based, with its code frame (Vite prints a Rollup
 * `loc`'s 0-based column as given).
 */
export interface DevViolationError extends Error {
  id?: string
  /** Each report and its position (a host recording one diagnostic per report). */
  reports: Array<{ message: string; at?: { line: number; column: number } }>
}

export function devViolationError(
  reports: Array<DevReport>,
  ctx: ReportContext,
): DevViolationError {
  const each = reports.map((r) => {
    const loc = r.info.importerLoc
    return {
      message: formatViolation(r.violation, r.info, ctx),
      ...(loc && { at: { line: loc.line, column: loc.column } }),
    }
  })
  const message = each.map((r) => r.message).join('\n')
  const error = Object.assign(new Error(message), {
    reports: each,
  }) as DevViolationError
  error.stack = message
  const [first] = reports
  if (first) {
    error.id = first.info.importerLoc?.file ?? first.info.importer
  }
  return error
}
