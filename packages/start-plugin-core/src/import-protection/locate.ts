/**
 * Original positions of a compile's offsets (J6.5, G6): an offset of the input
 * text → its 1-based line and column, through the input map when the input is
 * another plugin's output (MDX, Vue, an alias transform). A position the map
 * does not cover is no position (never compiled coordinates).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { TraceMap, traceSegment } from '@jridgewell/trace-mapping'
import { SourceText, normalizePath } from '@tanstack/router-utils/compiler'
import type { SourceMapInput } from '@jridgewell/trace-mapping'
import type { InputSourceMap } from '@tanstack/router-utils/compiler'

export interface OriginalLocation {
  /** Absolute path of the original source. */
  file: string
  /** 1-based line. */
  line: number
  /** 1-based UTF-16 column. */
  column: number
}

const traced = new WeakMap<InputSourceMap, TraceMap>()

/** The original position of a 0-based generated line/column, or null when the map does not cover it. */
export function originalPositionFor(
  map: InputSourceMap,
  line: number,
  column: number,
  mapFile: string,
): OriginalLocation | null {
  let trace = traced.get(map)
  if (!trace) {
    trace = new TraceMap(map as SourceMapInput)
    traced.set(map, trace)
  }
  const found = traceSegment(trace, line, column)
  // (a one-field segment starts generated text that maps to nothing)
  if (found === null || found.length === 1) {
    return null
  }
  const source = map.sources[found[1]]
  if (typeof source !== 'string') {
    return null
  }
  const root = map.sourceRoot ?? ''
  return {
    file: resolveSource(mapFile, root, source),
    line: found[2] + 1,
    column: found[3] + 1,
  }
}

/**
 * A map `sources` entry, absolute: a URL or path joined to `sourceRoot`
 * unless it is absolute itself, then resolved against the map's file (a
 * relative entry is never taken as a file name). A `file:` URL is its path.
 */
function resolveSource(
  mapFile: string,
  sourceRoot: string,
  source: string,
): string {
  const absolute = source.startsWith('file://') || path.isAbsolute(source)
  const joined =
    absolute || !sourceRoot
      ? source
      : sourceRoot.startsWith('file://')
        ? new URL(source, sourceRoot.replace(/\/?$/, '/')).href
        : path.posix.join(sourceRoot, source)
  if (joined.startsWith('file://')) {
    try {
      return normalizePath(fileURLToPath(joined))
    } catch {
      return joined
    }
  }
  if (path.isAbsolute(joined)) {
    return normalizePath(joined)
  }
  return normalizePath(path.resolve(path.dirname(mapFile), joined))
}

/** The text map `map` (of `mapFile`'s input) holds of `file`, a source it resolves to that file, or null. */
export function sourceContentOf(
  map: InputSourceMap,
  mapFile: string,
  file: string,
): string | null {
  const root = map.sourceRoot ?? ''
  const index = map.sources.findIndex(
    (s) => typeof s === 'string' && resolveSource(mapFile, root, s) === file,
  )
  return index < 0 ? null : (map.sourcesContent?.[index] ?? null)
}

/**
 * Locates offsets of one input text: `at(offset)` is the original position
 * (through `inputMap` when there is one; `file` is the importer when there
 * is none).
 */
export class Locator {
  /** Lines by every ECMAScript terminator (positions of the input itself). */
  private ecma: SourceText | null = null
  /** Lines by LF only: how a map's producer counts the generated lines (a lone CR breaks no line). */
  private lf: SourceText | null = null

  constructor(
    private readonly code: string,
    private readonly file: string,
    private readonly inputMap: () => InputSourceMap | null,
  ) {}

  at(offset: number): OriginalLocation | null {
    if (offset < 0 || offset > this.code.length) {
      return null
    }
    const map = this.inputMap()
    if (map === null) {
      this.ecma ??= new SourceText(this.code)
      const { line, column } = this.ecma.locate(offset)
      return { file: this.file, line: line + 1, column: column + 1 }
    }
    this.lf ??= new SourceText(this.code, { lines: 'lf' })
    const { line, column } = this.lf.locate(offset)
    return originalPositionFor(map, line, column, this.file)
  }

  /** The code frame of an original location `at` gave (null without the original text). */
  frame(loc: OriginalLocation): CodeFrame | null {
    const map = this.inputMap()
    const text =
      map === null
        ? loc.file === this.file
          ? this.code
          : null
        : sourceContentOf(map, this.file, loc.file)
    // (lines counted like `at` counts them: the input by every ECMAScript
    // terminator, a map's sources by LF)
    return text === null
      ? null
      : codeFrame(text, loc, map === null ? /\r\n|[\n\r\u2028\u2029]/ : /\r?\n/)
  }
}

/** Vitest-style lines of the original source around a location (`ViolationInfo.snippet`). */
export interface CodeFrame {
  lines: Array<string>
  highlightLine: number
  /** `file:line:column`. */
  location: string
}

const CONTEXT_LINES = 2

export function codeFrame(
  text: string,
  loc: OriginalLocation,
  lineBreaks: RegExp,
): CodeFrame | null {
  const all = text.split(lineBreaks)
  if (loc.line > all.length) {
    return null
  }
  const first = Math.max(1, loc.line - CONTEXT_LINES)
  const last = Math.min(all.length, loc.line + CONTEXT_LINES)
  const gutter = String(last).length
  const lines: Array<string> = []
  for (let n = first; n <= last; n++) {
    const marker = n === loc.line ? '>' : ' '
    lines.push(`  ${marker} ${String(n).padStart(gutter)} | ${all[n - 1]}`)
    if (n === loc.line) {
      lines.push(`    ${' '.repeat(gutter)} | ${' '.repeat(loc.column - 1)}^`)
    }
  }
  return {
    lines,
    highlightLine: loc.line,
    location: `${loc.file}:${loc.line}:${loc.column}`,
  }
}
