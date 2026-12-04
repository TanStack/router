/**
 * One diagnostic channel (SPEC §5.7, G5): everything a user would see
 * reported while work runs, merged in order: Vite's logger, bundler
 * compilations, a tool's logger (minus repeated compilation reports), other
 * reports, and with `capturePrinted` what the process prints (Vitest spies,
 * silenced). "Nothing reported" is `expectNoProblems`.
 */
import { formatWithOptions, stripVTControlCharacters } from 'node:util'
import { createLogger } from 'vite'
import { vi } from 'vitest'
import { describeError, diagnosticsOf, everyChannelOf } from './diagnostics'
import type {
  BuildReports,
  Diagnostic,
  DiagnosticSource,
  Severity,
} from './diagnostics'
import type { Logger } from 'vite'

export type { DiagnosticSource } from './diagnostics'

/** A diagnostic of a channel: always says where it came from. */
export type ChannelDiagnostic = Diagnostic & { source: DiagnosticSource }

export interface DiagnosticChannel {
  readonly diagnostics: Array<ChannelDiagnostic>
  mark: () => number
  /** What was reported after `mark` (a value of `mark()`). */
  since: (mark: number) => Array<ChannelDiagnostic>
  viteLogger: () => Logger
  /**
   * Records a compilation's errors and warnings (source `bundler`), replacing
   * the same `compiler`'s previous report. Call it before the tool prints its
   * own summary, so `reportLogged()` recognises the summary.
   */
  reportCompilation: (compilation: {
    errors?: Iterable<unknown>
    warnings?: Iterable<unknown>
    compiler?: object
  }) => void
  /** Records a tool's logger output under `source`, unless it repeats a recorded compilation report or is Rsbuild's failed-compile status line. */
  reportLogged: (
    message: unknown,
    args: Array<unknown>,
    severity: Severity,
    source: DiagnosticSource,
  ) => void
  /** Records any captured value (`diagnosticsOf`) under `source`. */
  report: (value: unknown, severity: Severity, source: DiagnosticSource) => void
  /** Called with each diagnostic as it is recorded. */
  onDiagnostic: (listener: (diagnostic: ChannelDiagnostic) => void) => void
  /** Stops recording (idempotent). */
  close: () => void
}

const consoleSeverities = {
  error: 'error',
  warn: 'warning',
  log: 'info',
  info: 'info',
  debug: 'info',
} as const

function consoleText(args: Array<unknown>) {
  return stripVTControlCharacters(
    args
      .map((arg) =>
        arg instanceof Error
          ? describeError(arg)
          : typeof arg === 'string'
            ? arg
            : formatWithOptions({ colors: false }, '%o', arg),
      )
      .join(' '),
  )
}

type Printed = ChannelDiagnostic & { severity: Severity }
type Printer = readonly [
  object: Record<string, unknown>,
  key: string,
  read: (args: Array<unknown>) => Printed,
]

const printers: ReadonlyArray<Printer> = [
  ...Object.entries(consoleSeverities).map(
    ([method, severity]): Printer => [
      console as never,
      method,
      (args) => ({
        severity,
        text: consoleText(args),
        raw: args,
        source: 'console',
      }),
    ],
  ),
  ...(['stdout', 'stderr'] as const).map(
    (stream): Printer => [
      process[stream] as never,
      'write',
      ([chunk]) => {
        const text =
          typeof chunk === 'string'
            ? chunk
            : chunk instanceof Uint8Array
              ? Buffer.from(chunk).toString('utf8')
              : String(chunk)
        return {
          severity: stream === 'stderr' ? 'warning' : 'info',
          text: stripVTControlCharacters(text).replace(/\r?\n$/, ''),
          raw: text,
          source: stream,
        }
      },
    ],
  ),
]

/** The open captures; each receives what is printed while it is open. */
const captures = new Set<DiagnosticChannel>()
/** A concurrent file's capture: it receives what is printed while no other capture is open. */
let fileCapture: DiagnosticChannel | undefined
/** Each printer's spy, its previous implementation, and whether a test made it (`kept`). */
const spies = new Map<
  Printer,
  { spy: Mock; previous?: Procedure; kept: boolean }
>()
type Procedure = (...args: Array<unknown>) => unknown
type Mock = ReturnType<typeof vi.fn<Procedure>>

/** Puts the spies in place while a capture is open, also after Vitest restored them; a test's own spy is kept. */
export function spyOnPrinting() {
  if (captures.size === 0) {
    return
  }
  for (const printer of printers) {
    const [object, key, read] = printer
    if (object[key] === spies.get(printer)?.spy) {
      continue
    }
    const kept = vi.isMockFunction(object[key])
    const spy = vi.spyOn(object, key as never) as unknown as Mock
    const previous = spy.getMockImplementation()
    spies.set(printer, { spy, previous, kept })
    spy.mockImplementation((...args) => {
      const printed = read(args)
      const others = [...captures].filter((open) => open !== fileCapture)
      for (const open of others.length > 0 ? others : captures) {
        open.report(printed, printed.severity, printed.source)
      }
      if (previous) {
        return previous(...args)
      }
      const callback = args.at(-1)
      if (key === 'write' && typeof callback === 'function') {
        queueMicrotask(() => (callback as () => void)())
      }
      return key === 'write' ? true : undefined
    })
  }
}

/**
 * Records what the process prints in `channel`, silenced, until the returned
 * stop. Captures open at once each receive everything. Serial files only.
 */
export function capturePrinted(channel: DiagnosticChannel): () => void {
  captures.add(channel)
  spyOnPrinting()
  return () => {
    if (captures.delete(channel) && captures.size === 0) {
      unspyPrinting()
    }
  }
}

/** Puts the printers back (a spy a test made keeps being one). */
function unspyPrinting() {
  for (const [printer, { spy, previous, kept }] of spies) {
    // (unless Vitest restored it before a test)
    if (printer[0][printer[1]] === spy) {
      if (kept) {
        spy.mockImplementation(previous!)
      } else {
        spy.mockRestore()
      }
    }
  }
  spies.clear()
}

/** A dev server's capture, but in a concurrent file, whose own capture reads what is printed. */
export function captureServerPrinted(channel: DiagnosticChannel) {
  return fileCapture ? () => {} : capturePrinted(channel)
}

/** The capture of a concurrent file, from `beforeAll` to `afterAll`. */
export function captureFilePrinted(): () => Array<ChannelDiagnostic> {
  const channel = openDiagnosticChannel()
  fileCapture = channel
  const stop = capturePrinted(channel)
  return () => {
    stop()
    fileCapture = undefined
    channel.close()
    return channel.diagnostics
  }
}

/** Lines without colours, indentation or blank lines, for comparison. */
function contentOf(text: string) {
  return stripVTControlCharacters(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n')
}

/** What a tool printing a compilation's error again would quote (inner errors may be left out). */
function quotedOf(item: unknown) {
  const message =
    typeof item === 'string'
      ? item
      : typeof (item as { message?: unknown } | null)?.message === 'string'
        ? (item as { message: string }).message
        : undefined
  return message === undefined
    ? ''
    : contentOf(message.split('-- inner error --')[0]!)
}

/** Rsbuild's status line of a failed compile (`build failed in 0.12s`): it adds nothing. */
const rsbuildFailedStatus =
  /^build failed in (?:\d+(?:\.\d+)?s|\d+m(?: \d+(?:\.\d+)?s)?)(?: \([^()\n]+\))?$/

/** Opens a channel, recording until close(). */
export function openDiagnosticChannel(): DiagnosticChannel {
  const diagnostics: Array<ChannelDiagnostic> = []
  const listeners: Array<(diagnostic: ChannelDiagnostic) => void> = []
  let closed = false
  const push = (diagnostic: ChannelDiagnostic) => {
    if (closed) {
      return
    }
    diagnostics.push(diagnostic)
    for (const listener of listeners) {
      listener(diagnostic)
    }
  }
  /** Each compiler's latest report: its messages and whether it failed. */
  const compiled = new Map<
    object,
    { messages: Array<string>; failed: boolean }
  >()
  /** The compiler of reports that name none. */
  const channelCompiler = {}

  const report = (
    value: unknown,
    severity: Severity,
    source: DiagnosticSource,
  ) => {
    for (const diagnostic of diagnosticsOf(value, severity)) {
      push({ ...diagnostic, source })
    }
  }

  return {
    diagnostics,
    mark: () => diagnostics.length,
    since: (mark) => diagnostics.slice(mark),
    viteLogger: () => {
      // Vite's own logger (its `warnOnce` too), printing to the channel
      const logger = createLogger('info', {
        allowClearScreen: false,
        console: {
          log: (message: unknown) => report(message, 'info', 'vite'),
          warn: (message: unknown) => report(message, 'warning', 'vite'),
          error: () => {},
        } as unknown as Console,
      })
      // The error object Vite passes carries the structured location, which
      // the logger prints as text only
      const viteError = logger.error
      logger.error = (message, errorOptions) => {
        const error: unknown = errorOptions?.error ?? message
        report(
          error instanceof Error || typeof error === 'object' ? error : message,
          'error',
          'vite',
        )
        viteError(message, errorOptions)
      }
      return logger
    },
    reportCompilation: (compilation) => {
      const errors = [...(compilation.errors ?? [])]
      const warnings = [...(compilation.warnings ?? [])]
      report(errors, 'error', 'bundler')
      report(warnings, 'warning', 'bundler')
      compiled.set(compilation.compiler ?? channelCompiler, {
        messages: [...errors, ...warnings]
          .map(quotedOf)
          .filter((quoted) => quoted !== ''),
        failed: errors.length > 0,
      })
    },
    reportLogged: (message, args, severity, source) => {
      const printed = [message, ...args]
      const content = contentOf(consoleText(printed))
      const reprint =
        (severity === 'error' || severity === 'warning') &&
        // The report's messages, each from the start of a line
        ([...compiled.values()].some(({ messages }) =>
          messages.some((quoted) => `\n${content}`.includes(`\n${quoted}`)),
        ) ||
          (severity === 'error' &&
            rsbuildFailedStatus.test(content) &&
            [...compiled.values()].some(({ failed }) => failed)))
      if (reprint) {
        return
      }
      if (args.length === 0) {
        report(message, severity, source)
      } else {
        push({ severity, text: consoleText(printed), raw: printed, source })
      }
    },
    report,
    onDiagnostic: (listener) => {
      listeners.push(listener)
    },
    close: () => {
      if (!closed) {
        closed = true
        // A plugin holding the channel's logger may outlive the build (Vite 8
        // keeps every plugin it was given): it keeps no listener, nor the
        // compilers it reported
        listeners.length = 0
        compiled.clear()
      }
    },
  }
}

/** Runs `run` with a channel open and capturing what is printed; returns its result and the reports. */
export async function captureDiagnostics<T>(
  run: (channel: DiagnosticChannel) => T | Promise<T>,
): Promise<{ result: T; diagnostics: Array<ChannelDiagnostic> }> {
  const channel = openDiagnosticChannel()
  const stop = capturePrinted(channel)
  try {
    const result = await run(channel)
    return { result, diagnostics: [...channel.diagnostics] }
  } finally {
    stop()
    channel.close()
  }
}

/** The diagnostics that are problems: severity `warning` or `error`. */
export function problems<T extends Diagnostic>(diagnostics: Array<T>) {
  return diagnostics.filter(
    (diagnostic) =>
      diagnostic.severity === 'warning' || diagnostic.severity === 'error',
  )
}

/** Asserts that no channel reported a `warning` or an `error` (`info` allowed). */
export function expectNoProblems(
  diagnostics: Array<Diagnostic> | BuildReports,
  message = 'nothing reported',
) {
  const found = problems(everyChannelOf(diagnostics))
  if (found.length > 0) {
    throw new Error(
      `${message}: expected no warning or error on any channel, got ${found.length}:\n${found
        .map(
          (diagnostic) =>
            `  [${diagnostic.source ?? 'unknown'} ${diagnostic.severity}] ${diagnostic.text.replace(/\n/g, '\n    ')}`,
        )
        .join('\n')}`,
    )
  }
}
