/**
 * One diagnostic channel (SPEC §5.7, G5): everything a user would see
 * reported while a piece of work runs, merged, in order:
 * - Vite's logger (`viteLogger()`: `warn`/`warnOnce` as `warning`, `error`
 *   with the error object it carries, `info` as `info`);
 * - a bundler compilation's errors and warnings (`reportCompilation()`:
 *   Rspack, webpack, Rsbuild), each recorded once, from the compilation;
 * - a tool's own logger (`reportLogged()`, e.g. Rsbuild's: source
 *   `rsbuild`), except what only prints a compilation report again;
 * - anything else a harness reads (`report()`), e.g. a page's console;
 * - with `capturePrinted(channel)`, what the process prints meanwhile:
 *   `console.*` (`error`, `warn`; `log`, `info`, `debug` as `info`) and
 *   direct writes to `process.stderr` (`warning`) and `process.stdout`
 *   (`info`), read through Vitest's spies and silenced. The spies are the
 *   process's: captures open at once each receive everything. Serial files
 *   capture per build and per dev server; a concurrent file's dev servers
 *   leave it to the file's own capture (`captureFilePrinted`).
 *
 * SPEC §5.7 frees the channel: a compiler may warn through `console.warn`,
 * Vite's logger or the bundler's compilation. So "nothing reported" is
 * `expectNoProblems(channel.diagnostics)` (no `warning` and no `error`;
 * `info` is not a problem). `mark()` / `since(mark)` slice what a step
 * reported. Every entry is a `Diagnostic` of `./diagnostics` with its
 * `source`, so the content matchers read it as any other diagnostic.
 */
import { formatWithOptions, stripVTControlCharacters } from 'node:util'
import { TestRunner, onTestFinished, vi } from 'vitest'
import { describeError, diagnosticsOf, everyChannelOf } from './diagnostics'
import type {
  BuildReports,
  Diagnostic,
  DiagnosticSource,
  Severity,
} from './diagnostics'
import type { LogErrorOptions, Logger } from 'vite'

export type { DiagnosticSource } from './diagnostics'

/** A diagnostic of a channel: always says where it came from. */
export type ChannelDiagnostic = Diagnostic & { source: DiagnosticSource }

export interface DiagnosticChannel {
  /** Everything reported while the channel was open, in order. */
  readonly diagnostics: Array<ChannelDiagnostic>
  /** The position after the last diagnostic, for `since()`. */
  mark: () => number
  /** What was reported after `mark` (a value of `mark()`). */
  since: (mark: number) => Array<ChannelDiagnostic>
  /**
   * A Vite `customLogger` feeding the channel (source `vite`). Vite's own
   * informational output (`info`) is recorded with severity `info`.
   */
  viteLogger: () => Logger
  /**
   * Records a bundler compilation's errors and warnings (Rspack, webpack;
   * a compilation, its stats JSON, or any `{ errors, warnings }`), source
   * `bundler`. Call it when the compile ends, before the tool prints its
   * own summary of it (Rspack: a `done` tap of an early stage), so that
   * `reportLogged()` recognises the summary. It replaces the previous report
   * of the same `compiler` (a compilation's own; default: one compiler per
   * channel): a summary repeats each compiler's latest compilation.
   */
  reportCompilation: (compilation: {
    errors?: Iterable<unknown>
    warnings?: Iterable<unknown>
    compiler?: object
  }) => void
  /**
   * Records what a tool's logger printed (e.g. Rsbuild's `customLogger`)
   * under `source`, unless it only prints again the latest compilation
   * report of a compiler this channel recorded (Rsbuild's "Build errors: …")
   * or is Rsbuild's status line of a failed compile ("build failed in
   * 0.12s", while a compiler's latest compile failed).
   */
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

/** The text of `console.*` arguments, as the console would print them. */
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

/** What the process prints through: `console.*` and the two streams. */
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
/**
 * A concurrent file's capture (`captureFilePrinted`): it receives what is
 * printed while no other capture is open.
 */
let fileCapture: DiagnosticChannel | undefined
/**
 * The spy of each printer, the implementation it had before, and whether a
 * test made it (`kept`: it stays a spy).
 */
const spies = new Map<
  Printer,
  { spy: Mock; previous?: Procedure; kept: boolean }
>()
type Procedure = (...args: Array<unknown>) => unknown
type Mock = ReturnType<typeof vi.fn<Procedure>>

/**
 * Puts the spies in place while a capture is open: at its start, and again
 * when Vitest restored them (`vi.restoreAllMocks` after each test in the
 * setup file, `restoreMocks`). A spy the test made itself is kept: it
 * records the calls too.
 */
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
 * Records in `channel` what the process prints until the returned stop is
 * called, silenced (see the module comment): as long as what opened it (a
 * dev server a file shares included). Captures that are open at once each
 * receive everything; stopping one leaves the others'. Serial files only.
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

/**
 * `stop`, also called when the current test ends: for a capture of a step
 * of a test (a build, `captureDiagnostics`), which a test that times out
 * never ends itself.
 */
export function stopWithTest(stop: () => void) {
  if (TestRunner.getCurrentTest()) {
    onTestFinished(stop)
  }
  return stop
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

/**
 * A dev server's capture (`capturePrinted`), but in a concurrent file,
 * whose own capture (`captureFilePrinted`) reads what is printed: output
 * there belongs to no one test.
 */
export function captureServerPrinted(channel: DiagnosticChannel) {
  return fileCapture ? () => {} : capturePrinted(channel)
}

/**
 * The capture of a concurrent file, from its `beforeAll` to its `afterAll`
 * (`./concurrent-setup`): what is printed while no other capture is open.
 */
export function captureFilePrinted(): () => Array<ChannelDiagnostic> {
  const channel = openDiagnosticChannel()
  fileCapture = channel
  const stop = capturePrinted(channel)
  return () => {
    stop()
    // (and a capture of a file hook whose work never ended)
    captures.clear()
    unspyPrinting()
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

/**
 * What a tool printing a compilation's error or warning again would quote:
 * its message (a tool may leave out the nested errors after webpack's
 * `-- inner error --`).
 */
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

/**
 * Rsbuild's status line of a compile that failed, as Rsbuild prints it
 * (`build failed in 0.12s`, `1m 2.5s`, with the environment's name when it
 * builds several): it names nothing the compilation's report does not.
 */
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
  /**
   * Each compiler's latest compilation report: its messages (`quotedOf`),
   * what a tool's summary of the compile repeats, and whether it failed
   * (what the tool's status line of a failed compile follows).
   */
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
      const warned = new Set<string>()
      const logger: Logger = {
        hasWarned: false,
        info: (message) => report(message, 'info', 'vite'),
        warn: (message) => {
          logger.hasWarned = true
          report(message, 'warning', 'vite')
        },
        warnOnce: (message) => {
          if (!warned.has(message)) {
            warned.add(message)
            logger.warn(message)
          }
        },
        // The error object Vite passes carries the structured location
        error: (message: unknown, errorOptions?: LogErrorOptions) => {
          const error = errorOptions?.error ?? message
          report(
            error instanceof Error || typeof error === 'object'
              ? error
              : message,
            'error',
            'vite',
          )
        },
        clearScreen: () => {},
        hasErrorLogged: () => false,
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

/**
 * Runs `run` with a channel open and capturing what the process prints
 * (`capturePrinted`; serial tests only), and returns its result and
 * everything reported meanwhile. `run` receives the channel, e.g. to give a
 * dev server its Vite logger.
 */
export async function captureDiagnostics<T>(
  run: (channel: DiagnosticChannel) => T | Promise<T>,
): Promise<{ result: T; diagnostics: Array<ChannelDiagnostic> }> {
  const channel = openDiagnosticChannel()
  const stop = stopWithTest(capturePrinted(channel))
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

/**
 * Asserts that no channel reported a problem (a `warning` or an `error`):
 * the "nothing reported" check. `info` output is allowed. Takes the
 * diagnostics a scope recorded, or a whole build (`BuildResult`,
 * `BuildError`): its reports and what it printed. The failure lists every
 * problem with its source.
 */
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
