/**
 * What a user is told about a problem (SPEC G5, J2.8, §5.7): tests capture
 * what the user sees (errors, bundler reports, console output) and check
 * that a problem was reported, by severity, file and position only, never
 * by wording, code frame, channel or path spelling.
 */
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { inspect, stripVTControlCharacters } from 'node:util'
import { expect } from 'vitest'

export type Severity = 'error' | 'warning' | 'info'

/** The channel a diagnostic was reported on (`./diagnostic-channel`). */
export type DiagnosticSource =
  | 'console'
  | 'stdout'
  | 'stderr'
  | 'vite'
  | 'rsbuild'
  | 'bundler'
  | 'page'
  | 'thrown'

/** One message a user sees. */
export interface Diagnostic {
  severity: Severity
  /** Everything the user reads (colours removed): message, code frame, structured fields as `file:line:column`. */
  text: string
  raw: unknown
  /** The channel it was reported on, when a channel recorded it. */
  source?: DiagnosticSource
  /**
   * The files and positions the tool gave as fields (its own: `own`; and its
   * aggregated errors' and cause's), and how the text prints each. Its own
   * location decides the position; without one, the text does.
   */
  locations?: Array<{
    file: string
    line?: number
    column?: number
    printed: string
    own?: true
    /** Its file is a webpack or Rspack request (`loader!./src/a.ts`). */
    request?: true
    /** Its column is as webpack or Rspack gave it (`loc.start`, `"3:5-10"`): 0- or 1-based. */
    asGiven?: true
  }>
}

export interface DiagnosticExpectation {
  /**
   * Accepted severities. Default: `warning` or `error` (an `info` line
   * reports nothing).
   */
  severity?: Severity | Array<Severity>
  /** The file the diagnostic must name: absolute, or relative to `root`. */
  file?: string
  /** The project root `file` is relative to. */
  root?: string
  /**
   * The position in the original source: 1-based line and optional column
   * (1-based; webpack's and Rspack's 0-based `loc.start` columns meet it too,
   * and so does a text's `line:column` one to the left: Vite and esbuild print
   * 0-based columns). With `file`, it must come after the text names the file
   * and before it names another (a code frame's line anywhere).
   */
  position?: { line: number; column?: number }
  /** How many diagnostics must match (default: at least one). */
  times?: number
}

/** The diagnostics a captured value carries. */
export function diagnosticsOf(
  value: unknown,
  severity: Severity = 'error',
): Array<Diagnostic> {
  if (value === undefined || value === null) {
    return []
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => diagnosticsOf(item, severity))
  }
  // Already a diagnostic (e.g. a `BuildError`'s warnings): its own severity
  if (isDiagnostic(value)) {
    return [value]
  }
  if (typeof value === 'string') {
    return [{ severity, text: stripVTControlCharacters(value), raw: value }]
  }
  if (typeof value !== 'object') {
    return [{ severity, text: String(value), raw: value }]
  }
  const record = value as Record<string, unknown>
  const errors = Array.isArray(record.errors) ? record.errors : []
  const warnings = Array.isArray(record.warnings) ? record.warnings : []
  if (
    !hasMessage(record) &&
    (Array.isArray(record.errors) || Array.isArray(record.warnings))
  ) {
    // A build result or stats: its errors and warnings are the diagnostics.
    return [
      ...diagnosticsOf(errors, 'error'),
      ...diagnosticsOf(warnings, 'warning'),
    ]
  }
  // An error (with the errors it aggregates, e.g. a `BuildError` or an
  // esbuild failure, read as one) and the warnings it carries.
  const locations = locationsOf(record)
  return [
    {
      severity,
      text: describe(record),
      raw: value,
      ...(locations.length > 0 && { locations }),
    },
    ...diagnosticsOf(warnings, 'warning'),
  ]
}

/** The located positions of an error object, its aggregated errors and cause. */
function locationsOf(
  record: Record<string, unknown>,
  depth = 0,
): NonNullable<Diagnostic['locations']> {
  const { file, line, column, printed, request, asGiven } = locationOf(record)
  return [
    ...(file !== undefined
      ? [
          {
            file,
            ...(request && { request }),
            ...(asGiven && { asGiven }),
            ...(line !== undefined && { line }),
            ...(column !== undefined && { column }),
            printed,
            ...(depth === 0 && { own: true as const }),
          },
        ]
      : []),
    ...(depth < 3
      ? [
          ...(Array.isArray(record.errors) ? record.errors : []),
          record.cause,
        ].flatMap((nested) =>
          nested && typeof nested === 'object'
            ? locationsOf(nested as Record<string, unknown>, depth + 1)
            : [],
        )
      : []),
  ]
}

export function describeError(error: object): string {
  return describe(error as Record<string, unknown>)
}

function hasMessage(record: Record<string, unknown>) {
  return typeof record.message === 'string' || typeof record.text === 'string'
}

/**
 * The file and position an error or warning gives as fields, and how its
 * text prints them: Rollup/Vite/Babel/esbuild `loc` (0-based column, printed
 * 1-based); webpack/Rspack `loc.start` and `line:column-column`, as given.
 */
function locationOf(record: Record<string, unknown>): {
  file?: string
  line?: number
  column?: number
  printed: string
  /** The file is a webpack or Rspack request (`moduleName`: loaders, `!`). */
  request?: true
  asGiven?: true
} {
  const loc = (record.loc ?? record.location) as
    | {
        file?: unknown
        line?: unknown
        column?: unknown
        start?: { line?: unknown; column?: unknown }
      }
    | string
    | undefined
  const module = record.module as { resource?: unknown } | null | undefined
  const file = [
    typeof loc === 'object' ? loc.file : undefined,
    record.id,
    record.file,
    record.moduleName,
    // a webpack / Rspack compilation error's module (Rsbuild prints its file)
    typeof module?.resource === 'string'
      ? module.resource.split('?')[0]
      : undefined,
  ].find(
    (candidate): candidate is string =>
      typeof candidate === 'string' && candidate !== '',
  )
  const request = file !== undefined && file === record.moduleName
  const located = locationParts(loc, file)
  return request ? { ...located, request } : located
}

function locationParts(
  loc:
    | {
        file?: unknown
        line?: unknown
        column?: unknown
        start?: { line?: unknown; column?: unknown }
      }
    | string
    | undefined,
  file: string | undefined,
): {
  file?: string
  line?: number
  column?: number
  printed: string
  asGiven?: true
} {
  if (typeof loc === 'object' && typeof loc.line === 'number') {
    const column = typeof loc.column === 'number' ? loc.column + 1 : undefined
    return {
      file,
      line: loc.line,
      column,
      printed: `${file ?? ''}:${loc.line}${column === undefined ? '' : `:${column}`}`,
    }
  }
  if (typeof loc === 'object' && typeof loc.start?.line === 'number') {
    const { line, column } = loc.start
    return {
      file,
      line,
      column: typeof column === 'number' ? column : undefined,
      printed: `${file ?? ''} ${line}${typeof column === 'number' ? `:${column}` : ''}`,
      asGiven: true,
    }
  }
  if (typeof loc === 'string') {
    const [, line, column] = /^(\d+)(?::(\d+))?/.exec(loc) ?? []
    return {
      file,
      line: line === undefined ? undefined : Number(line),
      column: column === undefined ? undefined : Number(column),
      printed: `${file ?? ''} ${loc}`,
      asGiven: true,
    }
  }
  return { file, printed: file ?? '' }
}

/** The text of an error or warning object: message, frame, location fields, aggregated errors and cause. */
function describe(record: Record<string, unknown>, depth = 0): string {
  const lines: Array<string> = []
  const message = [record.message, record.text].find(
    (candidate): candidate is string => typeof candidate === 'string',
  )
  if (message !== undefined) {
    lines.push(message)
  } else if (!(record instanceof Error)) {
    lines.push(inspect(record, { depth: 3 }))
  }
  for (const frame of [record.frame, record.codeframe]) {
    if (typeof frame === 'string') {
      lines.push(frame)
    }
  }
  const { printed } = locationOf(record)
  if (printed !== '') {
    lines.push(printed)
  }
  if (depth < 3) {
    for (const nested of [
      ...(Array.isArray(record.errors) ? record.errors : []),
      record.cause,
    ]) {
      if (typeof nested === 'string') {
        lines.push(nested)
      } else if (nested && typeof nested === 'object') {
        lines.push(describe(nested as Record<string, unknown>, depth + 1))
      }
    }
  }
  return stripVTControlCharacters(lines.join('\n'))
}

/**
 * The diagnostics of what `run` throws or rejects with. Fails when `run`
 * completes.
 */
export async function captureThrow(
  run: () => unknown,
): Promise<Array<Diagnostic>> {
  let result: unknown
  try {
    result = await run()
  } catch (error) {
    return diagnosticsOf(error, 'error')
  }
  throw new Error(
    `expected a throw or a rejection, got ${inspect(result, { depth: 2 })}`,
  )
}

/** Whether `diagnostic`'s severity, file and position meet `expected`. */
function meets(
  diagnostic: Diagnostic,
  expected: DiagnosticExpectation,
): boolean {
  const severities = ([] as Array<Severity>).concat(
    expected.severity ?? ['warning', 'error'],
  )
  if (!severities.includes(diagnostic.severity)) {
    return false
  }
  const reader =
    expected.file === undefined
      ? undefined
      : pathReader(expected.file, { ...expected, tail: true })
  const locations = diagnostic.locations ?? []
  const located = reader
    ? locations.filter(({ file, request }) => fieldNames(file, reader, request))
    : []
  const { line, column } = expected.position ?? {}
  const at = (location: (typeof locations)[number]) =>
    location.line === line &&
    (column === undefined ||
      location.column === column ||
      (location.asGiven === true && location.column === column - 1))
  const own = located.find(
    (location) => location.own && location.line !== undefined,
  )
  if (own) {
    // The tool's own fields name the file: they give its position
    return line === undefined || at(own)
  }
  const atPosition = located.some(at)
  // The text: a line that prints a field naming another file ends the file's
  // part (an expectation of no file reads all of it)
  const elsewhere = new Set(
    reader
      ? locations
          .filter((location) => !located.includes(location))
          .map(({ printed }) => printed)
      : [],
  )
  let text = ''
  const boundaries: Array<number> = []
  for (const line of diagnostic.text.split(/(?<=\n)/)) {
    if (elsewhere.has(line.replace(/\r?\n$/, ''))) {
      boundaries.push(text.length)
      text += line.replace(/[^\n]/g, ' ')
    } else {
      text += line
    }
  }
  const { mentions, lead } =
    expected.file === undefined
      ? fileMentionsOfAll(text)
      : fileMentions(
          text,
          expected.file,
          { ...expected, tail: true },
          boundaries,
        )
  if (mentions.length === 0 && located.length === 0) {
    return false
  }
  return (
    expected.position === undefined ||
    atPosition ||
    reportsPosition(mentions, lead, expected.position)
  )
}

/**
 * The diagnostics that meet `expected` (its `times` is ignored). `captured`
 * is diagnostics, or any value `diagnosticsOf` reads (an error, warnings).
 */
export function findDiagnostics(
  captured: unknown,
  expected: DiagnosticExpectation,
): Array<Diagnostic> {
  return toDiagnostics(captured).filter((diagnostic) =>
    meets(diagnostic, expected),
  )
}

function isDiagnostic(value: unknown): value is Diagnostic {
  return (
    typeof value === 'object' &&
    value !== null &&
    'severity' in value &&
    'raw' in value &&
    typeof (value as Diagnostic).text === 'string'
  )
}

/**
 * Diagnostics as given, or the diagnostics a captured value carries
 * (`diagnosticsOf`).
 */
function toDiagnostics(captured: unknown): Array<Diagnostic> {
  if (isDiagnostic(captured)) {
    return [captured]
  }
  if (Array.isArray(captured) && captured.every(isDiagnostic)) {
    return captured
  }
  return diagnosticsOf(captured)
}

/** What a build reported on each channel (`BuildResult`, `BuildError`). */
export interface BuildReports {
  /** The bundler's own reports and its plugins'. */
  warnings: Array<Diagnostic>
  /** What the build printed (`console.*`, the process streams). */
  consoleMessages: Array<Diagnostic>
}

/** The diagnostics of `captured` and, for a build's result or error, what it printed: every channel. */
export function everyChannelOf(captured: unknown): Array<Diagnostic> {
  const printed =
    typeof captured === 'object' &&
    captured !== null &&
    !Array.isArray(captured) &&
    !isDiagnostic(captured)
      ? (captured as { consoleMessages?: unknown }).consoleMessages
      : undefined
  return [
    ...toDiagnostics(captured),
    ...(Array.isArray(printed) ? toDiagnostics(printed) : []),
  ]
}

/**
 * Asserts that at least one diagnostic of `captured` (diagnostics, or any
 * value `diagnosticsOf` reads; exactly `times`, when given) meets
 * `expected`, and returns the first that does.
 */
export function expectDiagnostic(
  captured: unknown,
  expected: DiagnosticExpectation,
): Diagnostic {
  const all = toDiagnostics(captured)
  const matching = findDiagnostics(all, expected)
  const ok =
    expected.times === undefined
      ? matching.length > 0
      : matching.length === expected.times
  if (!ok) {
    const wanted =
      expected.times === undefined
        ? 'at least one diagnostic'
        : `exactly ${expected.times} diagnostic(s)`
    expect.fail(
      `expected ${wanted} meeting ${inspect(expected, { depth: 2 })}, ${matching.length} of ${all.length} do:\n${list(all)}`,
    )
  }
  return matching[0]!
}

/**
 * Asserts that no diagnostic of `captured` meets `expected`, read on every
 * channel (`everyChannelOf`).
 */
export function expectNoDiagnostic(
  captured: unknown,
  expected: Omit<DiagnosticExpectation, 'times'>,
  message = 'expected no diagnostic',
) {
  const matching = everyChannelOf(captured).filter((diagnostic) =>
    meets(diagnostic, expected),
  )
  if (matching.length > 0) {
    expect.fail(
      `${message} meeting ${inspect(expected, { depth: 2 })}, ${matching.length} do:\n${list(matching)}`,
    )
  }
}

function list(diagnostics: Array<Diagnostic>) {
  return diagnostics
    .map((diagnostic) => `[${diagnostic.severity}]\n${indent(diagnostic.text)}`)
    .join('\n')
}

function indent(text: string) {
  return text.replace(/^/gm, '    ')
}

/**
 * Whether `text` names `file` (SPEC §5.7, "absolute or project-relative"):
 * its absolute or real path, or its project-relative path as a whole path
 * (`src/a.ts` does not name `src/a.tsx`; `(auth)/` and `[id]/` are segments).
 */
export function mentionsFile(
  text: string,
  file: string,
  options: { root?: string } = {},
) {
  return fileMentions(text, file, options).mentions.length > 0
}

/** What a path can be spelled with in a message (`\\` read as `/`), but a space. */
const pathCharacter = /[\w.@$~+%#/()[\]-]/

/** The extensions of a file a message names without a directory. */
const sourceExtension =
  /\.(?:[cm]?[jt]sx?|vue|svelte|astro|mdx?|json|css|scss|sass|less|html)$/

/**
 * A code frame's line: a numbered line of source (`  2 | …`, `> 3 | …`,
 * `2 │ …`) or a marker line under one (`    |  ^`, `   · ─`).
 */
const frameLine = /^[^\w\n]*(?:>\s*)?\d+\s*[|│]|^\s*[|│·]\s*[\^~─]/
/** A code frame's highlighted line (`> 3 |`). */
const highlightedLine = /^[^\w\n]*>\s*(\d+)\s*[|│]/

/** Whether a path spelled in `said` ends at `end` (no path character or extension follows). */
function endsPath(said: string, end: number) {
  const next = said[end] ?? ''
  return (
    !/[\w/-]/.test(next) && !(next === '.' && /\w/.test(said[end + 1] ?? ''))
  )
}

const count = (text: string, character: string) =>
  text.split(character).length - 1

const posix = (value: string) => value.replaceAll('\\', '/')

/** The bundlers' module URLs: a namespace, then the path from `./`. */
const bundlerSchemes = new Set(['webpack', 'webpack-internal'])

/**
 * The path a spelled path names, or `undefined` (a web URL's path, except
 * Vite's `/@fs`): without an unclosed `(`/`[` (a stack frame's), a bundler
 * URL from its `./`, a `file:` URL without host, normalised.
 */
function normalizedPath(token: string, scheme?: string) {
  let spelled = token
  while (
    (spelled.startsWith('(') && count(spelled, '(') > count(spelled, ')')) ||
    (spelled.startsWith('[') && count(spelled, '[') > count(spelled, ']'))
  ) {
    spelled = spelled.slice(1)
  }
  const fs = spelled.lastIndexOf('/@fs/')
  if (scheme !== undefined && bundlerSchemes.has(scheme)) {
    const context = spelled.indexOf('/./')
    spelled =
      context === -1
        ? spelled.replace(/^\/\/[^/]*/, '')
        : spelled.slice(context + 1)
  } else if (fs !== -1) {
    spelled = spelled.slice(fs + '/@fs'.length)
  } else if (scheme === 'file') {
    spelled = spelled.replace(/^\/\/[^/]*/, '')
  } else if (scheme !== undefined) {
    return undefined
  }
  return path.posix.normalize(spelled)
}

/** How spelled paths name `file`; both read by `normalizedPath`. */
function pathReader(file: string, options: { root?: string; tail?: boolean }) {
  const absolute = path.isAbsolute(file)
    ? path.posix.normalize(posix(file))
    : options.root !== undefined
      ? path.posix.join(posix(options.root), posix(file))
      : undefined
  const relative =
    absolute === undefined
      ? path.posix.normalize(posix(file))
      : options.root !== undefined
        ? path.posix.relative(posix(options.root), absolute)
        : undefined
  const absolutes = [
    ...new Set(
      (absolute === undefined ? [] : [absolute, realOf(absolute)])
        .filter((spelling): spelling is string => spelling !== undefined)
        .map((spelling) => path.posix.normalize(posix(spelling))),
    ),
  ]
  const names = (
    token: string,
    scheme?: string,
  ): 'absolute' | 'relative' | undefined => {
    const normalized = normalizedPath(token, scheme)
    if (normalized === undefined) {
      return undefined
    }
    if (absolutes.includes(normalized)) {
      return 'absolute'
    }
    const tail = normalized.replace(/^\/+/, '').replace(/^(?:\.\.\/)+/, '')
    if (relative === undefined) {
      return options.tail === true &&
        tail.includes('/') &&
        absolutes.some((spelling) => spelling.endsWith(`/${tail}`))
        ? 'relative'
        : undefined
    }
    return tail === relative ||
      (tail.endsWith(`/${relative}`) &&
        (options.root === undefined ||
          absolutes.some((spelling) => spelling.endsWith(`/${tail}`))))
      ? 'relative'
      : undefined
  }
  const needles = [...absolutes]
  if (relative !== undefined) {
    needles.push(relative)
  } else if (options.tail) {
    // Every end of the path from one of its directories on, longest first
    for (const spelling of absolutes) {
      for (let at = 1; at < spelling.length; at++) {
        if (spelling[at - 1] === '/' && spelling.indexOf('/', at) !== -1) {
          needles.push(spelling.slice(at))
        }
      }
    }
  }
  return { names, needles }
}

/**
 * Whether a tool's file field names the file `reader` reads: without a
 * virtual id's `\0`, prefixes and query; a webpack/Rspack request from its
 * resource on. `#` starts a fragment in a URL only.
 */
function fieldNames(
  field: string,
  reader: ReturnType<typeof pathReader>,
  request?: boolean,
) {
  let spelled = posix(field).replace(/^\0/, '')
  if (request) {
    spelled = spelled.replace(/^.*!/, '').replace(/ \+ \d+ modules?$/, '')
  }
  spelled = spelled.replace(/\?.*$/, '')
  const scheme = /^([A-Za-z][\w+.-]*):(?=\/\/)/.exec(spelled)?.[1]
  if (scheme !== undefined) {
    return (
      reader.names(
        spelled.slice(scheme.length + 1).replace(/#.*$/, ''),
        scheme.toLowerCase(),
      ) !== undefined
    )
  }
  return (
    reader.names(spelled.replace(/^(?:[\w-]{2,}:)+(?=\/)/, '')) !== undefined
  )
}

interface FileMention {
  /** Where the naming starts in the text (ANSI colours removed, `\\` as `/`). */
  start: number
  end: number
  /** Whether it is the file's absolute path (or its real path). */
  absolute: boolean
  /** The text from the naming to where another file is named, code frame lines aside. */
  about: string
  /** The highlighted lines of the code frames in that part. */
  highlighted: Array<number>
}

/**
 * Where `text` names `file`, in order, and the highlighted code-frame lines
 * before the first naming (`lead`). Code frames name nothing. With `tail`,
 * an absolute `file` without a root is also named by the end of its path.
 * Limits: no percent-decoding, symlinks not resolved but through `realpath`
 * of `file`, `..` read lexically.
 */
function fileMentions(
  text: string,
  file: string,
  options: { root?: string; tail?: boolean },
  /** Where the text names another file a tool's field gave. */
  boundaries: ReadonlyArray<number> = [],
): { mentions: Array<FileMention>; lead: Array<number> } {
  const said = posix(stripVTControlCharacters(text))
  // The code frames' lines out of the prose, offsets kept
  const highlights: Array<{ at: number; line: number }> = []
  let prose = ''
  for (const line of said.split(/(?<=\n)/)) {
    if (frameLine.test(line)) {
      const highlighted = highlightedLine.exec(line)
      if (highlighted) {
        highlights.push({ at: prose.length, line: Number(highlighted[1]) })
      }
      prose += line.replace(/[^\n]/g, ' ')
    } else {
      prose += line
    }
  }
  const { names, needles } = pathReader(file, options)
  const pathStart = (at: number) => {
    let start = at
    while (start > 0 && pathCharacter.test(prose[start - 1]!)) {
      start--
    }
    if (
      prose[start] === '/' &&
      prose[start - 1] === ':' &&
      /[A-Za-z]/.test(prose[start - 2] ?? '') &&
      !/\w/.test(prose[start - 3] ?? '')
    ) {
      start -= 2
    }
    return start
  }
  const schemeAt = (start: number) => {
    const word = prose.slice(0, start + 2).match(/\S*$/)![0]
    return /([A-Za-z][\w+.-]*):\/\//.exec(word)?.[1]?.toLowerCase()
  }
  const found = new Map<number, { start: number; absolute: boolean }>()
  const record = (start: number, end: number, token: string) => {
    const how = names(token, schemeAt(start))
    const known = found.get(end)
    if (how !== undefined && (!known || start < known.start)) {
      found.set(end, { start, absolute: how === 'absolute' })
    }
    return how !== undefined
  }
  // The file's spellings as written (a space in a name)
  for (const needle of needles) {
    for (
      let at = prose.indexOf(needle);
      at !== -1;
      at = prose.indexOf(needle, at + 1)
    ) {
      const end = at + needle.length
      const start = pathStart(at)
      // (in a plain path, `#` is part of the name; in a URL, a fragment)
      if (
        endsPath(prose, end) &&
        (prose[end] !== '#' || schemeAt(start) !== undefined)
      ) {
        record(start, end, prose.slice(start, end))
      }
    }
  }
  const within = (index: number) =>
    [...found].some(([end, { start }]) => start <= index && index < end)
  /** Where the text names some other file: a path with a directory and an extension or a position. */
  const others: Array<number> = [...boundaries]
  for (const match of prose.matchAll(/[\w.@$~+%#/()[\]-]+/g)) {
    const start = pathStart(match.index)
    const trimmed = (spelled: string) => {
      let token = spelled.replace(/[.]+$/, '')
      while (
        (token.endsWith(')') && count(token, ')') > count(token, '(')) ||
        (token.endsWith(']') && count(token, ']') > count(token, '['))
      ) {
        token = token.slice(0, -1)
      }
      return token
    }
    const whole = trimmed(prose.slice(start, match.index) + match[0])
    // The file's naming: in a URL, up to its fragment; in a plain path, all
    const naming =
      schemeAt(start) === undefined ? whole : whole.replace(/#.*$/, '')
    if (within(start) || record(start, start + naming.length, naming)) {
      continue
    }
    // Another file's naming, read strictly: a file name ends at a `#` or
    // a `(line,column)` (it ends the file's part sooner)
    const token = trimmed(/^.*?\.[A-Za-z]\w*(?=[#(])/.exec(whole)?.[0] ?? whole)
    const end = start + token.length
    const scheme = schemeAt(start)
    const normalized = normalizedPath(token, scheme) ?? ''
    if (normalized === '' || normalized === '.' || normalized === '/') {
      // (a web URL: another file only with a position after its path, not
      // the port after its host)
      if (
        scheme !== undefined &&
        token.includes('/') &&
        /^:\d+(?::\d+)?(?![\d/])/.test(prose.slice(end))
      ) {
        others.push(start)
      }
      continue
    }
    const positioned = /^:\d/.test(prose.slice(end))
    if (
      normalized.includes('/')
        ? /\.[A-Za-z]\w*$/.test(normalized) || positioned
        : sourceExtension.test(normalized)
    ) {
      others.push(start)
    }
  }
  others.sort((a, b) => a - b)
  const mentions = [...found]
    .map(([end, { start, absolute: isAbsolute }]) => ({
      start,
      end,
      absolute: isAbsolute,
    }))
    .sort((a, b) => a.start - b.start)
  const first = Math.min(...others, ...mentions.map(({ start }) => start))
  return {
    mentions: mentions.map((mention) => {
      const until =
        others.find((other) => other > mention.start) ?? prose.length
      return {
        ...mention,
        about: prose.slice(mention.start, until),
        highlighted: highlights
          .filter(({ at }) => mention.start <= at && at < until)
          .map(({ line }) => line),
      }
    }),
    lead:
      mentions[0]?.start === first
        ? highlights.filter(({ at }) => at < first).map(({ line }) => line)
        : [],
  }
}

function realOf(file: string) {
  try {
    return realpathSync(file)
  } catch {
    return undefined
  }
}

/** All of a text, for an expectation that names no file. */
function fileMentionsOfAll(text: string) {
  return {
    mentions: [
      {
        about: text,
        highlighted: text
          .split('\n')
          .flatMap((line) => highlightedLine.exec(line)?.[1] ?? [])
          .map(Number),
      },
    ],
    lead: [],
  }
}

/**
 * Whether one of `mentions` reports `position` in its part of the text, or
 * `lead`'s frame line does; a column one to the left too (Vite's `File:` line
 * and esbuild print 0-based columns, webpack and Rspack either).
 */
function reportsPosition(
  mentions: Array<{ about: string; highlighted: Array<number> }>,
  lead: Array<number>,
  { line, column }: { line: number; column?: number },
) {
  if (column !== undefined) {
    const position = new RegExp(
      `(?<!\\d)${line}:(?:${column}|${column - 1})(?!\\d)`,
    )
    return mentions.some(({ about }) => position.test(about))
  }
  const position = new RegExp(`(?<!\\d):${line}(?!\\d)|(?<![\\d:])${line}:\\d`)
  return (
    mentions.some(
      ({ about, highlighted }) =>
        position.test(about) || highlighted.includes(line),
    ) || lead.includes(line)
  )
}

/** Line terminators of JavaScript (and of editors). */
const lineTerminator = /\r\n|[\n\r\u2028\u2029]/

/** The 1-based line and column of the first `needle` (or an offset) in `source`. */
export function diagnosticPosition(source: string, needle: string | number) {
  const offset = typeof needle === 'number' ? needle : source.indexOf(needle)
  if (offset < 0) {
    throw new Error(`${JSON.stringify(needle)} is not in the source`)
  }
  const lines = source.slice(0, offset).split(lineTerminator)
  return { line: lines.length, column: lines.at(-1)!.length + 1 }
}
