/**
 * Source-map assertions through `@jridgewell/trace-mapping` (SPEC G6,
 * §5.14): only "this generated position resolves to the user's file and
 * line (and column)" and "the map holds the file as written". Code is
 * located by parsed tokens or executed throws. `line` 1-based, `column`
 * 0-based; every JavaScript line terminator counts.
 */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  TraceMap,
  originalPositionFor,
  sourceContentFor,
} from '@jridgewell/trace-mapping'
import { parseSync } from 'vite'
import { expect } from 'vitest'
import { mentionsFile } from './diagnostics'
import type { SourceMapInput } from '@jridgewell/trace-mapping'

export type { SourceMapInput } from '@jridgewell/trace-mapping'

/** A position in a module: `line` 1-based, `column` 0-based. */
export interface Position {
  line: number
  column: number
}

/** An original position a map points at. */
export interface OriginalPosition extends Position {
  /** The source as the map names it (resolved against `sourceRoot`). */
  source: string
}

/** A map, in any form trace-mapping reads, or a map it already read. */
export type AnySourceMap = SourceMapInput | TraceMap | LooseSourceMap

/** A version 3 map as tools type it (`number` version, nullable sources). */
export interface LooseSourceMap {
  version: number
  mappings: string
  sources: ReadonlyArray<string | null | undefined>
  names?: ReadonlyArray<string>
  sourceRoot?: string
  sourcesContent?: ReadonlyArray<string | null>
  file?: string | null
}

function traceMap(map: AnySourceMap) {
  return map instanceof TraceMap ? map : new TraceMap(map as SourceMapInput)
}

/** The map of a `//# sourceMappingURL=data:` comment in `code`, or `undefined`. */
export function inlineSourceMap(code: string): SourceMapInput | undefined {
  const comments = [
    ...code.matchAll(
      /[#@] sourceMappingURL=data:application\/json(?:;charset=[\w-]+)?(;base64)?,([^\s*'"]+)/g,
    ),
  ]
  const last = comments.at(-1)
  if (!last) {
    return undefined
  }
  const json = last[1]
    ? Buffer.from(last[2]!, 'base64').toString('utf8')
    : decodeURIComponent(last[2]!)
  return JSON.parse(json) as SourceMapInput
}

const lineTerminators = /\r\n|[\n\r\u2028\u2029]/g

/** The position of `offset` in `code`. */
export function positionAt(code: string, offset: number): Position {
  let line = 1
  let lineStart = 0
  for (const match of code.slice(0, offset).matchAll(lineTerminators)) {
    line++
    lineStart = match.index + match[0].length
  }
  return { line, column: offset - lineStart }
}

/** A parsed syntax node (ESTree, with offsets). */
export interface SyntaxNode {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

function isNode(value: unknown): value is SyntaxNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as SyntaxNode).type === 'string' &&
    typeof (value as SyntaxNode).start === 'number'
  )
}

/** The nodes of `code` (parsed as `filename`, default `module.tsx`) `predicate` accepts, in order. */
export function findNodes(
  code: string,
  predicate: (node: SyntaxNode) => boolean,
  options: { filename?: string } = {},
): Array<SyntaxNode> {
  const { program, errors } = parseSync(
    options.filename ?? 'module.tsx',
    code,
    { sourceType: 'module' },
  )
  if (errors.length > 0) {
    throw new Error(
      `cannot parse the code: ${errors.map((error) => error.message).join('; ')}`,
    )
  }
  const found: Array<SyntaxNode> = []
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    if (typeof value !== 'object' || value === null) {
      return
    }
    if (isNode(value) && predicate(value)) {
      found.push(value)
    }
    for (const [key, child] of Object.entries(value)) {
      if (key !== 'parent') {
        visit(child)
      }
    }
  }
  visit(program)
  return found.sort((a, b) => a.start - b.start)
}

/** What `tokenOffsets` looks for. */
export type TokenQuery =
  /** An identifier (binding, reference, property or JSX name). */
  | { identifier: string }
  /** A string literal or a template part with this value, any quotes. */
  | { string: string }
  /** A `throw` statement. */
  | { throw: true }

/** Start offsets of the tokens of `code` matching `query`. */
export function tokenOffsets(
  code: string,
  query: TokenQuery,
  options: { filename?: string } = {},
): Array<number> {
  const matches = (node: SyntaxNode) => {
    if ('identifier' in query) {
      return (
        /Identifier$/.test(node.type) &&
        (node.name === query.identifier ||
          (node.type === 'PrivateIdentifier' &&
            `#${String(node.name)}` === query.identifier))
      )
    }
    if ('string' in query) {
      return (
        (node.type === 'Literal' && node.value === query.string) ||
        (node.type === 'JSXText' && node.value === query.string) ||
        (node.type === 'TemplateElement' &&
          (node.value as { cooked?: string } | undefined)?.cooked ===
            query.string)
      )
    }
    return node.type === 'ThrowStatement'
  }
  return findNodes(code, matches, options).map((node) => node.start)
}

/** The original position a generated position maps to, or `undefined`. */
export function originalPositionOf(
  map: AnySourceMap,
  generated: Position,
): OriginalPosition | undefined {
  const original = originalPositionFor(traceMap(map), generated)
  if (original.source === null) {
    return undefined
  }
  return {
    source: original.source,
    line: original.line,
    column: original.column,
  }
}

/** A frame of a stack trace, resolved through its file's map. */
export interface TracedFrame {
  /** The file (path or URL) the frame names. */
  location: string
  /** The frame's generated position. */
  generated: Position
  /** Where the map of `location` resolves it, when it has one. */
  original?: OriginalPosition
}

/** The frames of `stack` (V8, SpiderMonkey, JSC), each resolved through `mapOf(location)`. */
export function traceStack(
  stack: string,
  mapOf: (location: string) => AnySourceMap | undefined,
): Array<TracedFrame> {
  const frames: Array<TracedFrame> = []
  const maps = new Map<string, TraceMap | undefined>()
  for (const line of stack.split('\n')) {
    const frame =
      /((?:[a-z][\w+.-]*:\/\/?)?[^\s()@]+?):(\d+):(\d+)\)?\s*$/.exec(line)
    if (!frame) {
      continue
    }
    const location = frame[1]!
    if (!maps.has(location)) {
      const map = mapOf(location)
      maps.set(location, map === undefined ? undefined : traceMap(map))
    }
    // Stack columns are 1-based.
    const generated = { line: Number(frame[2]), column: Number(frame[3]) - 1 }
    const map = maps.get(location)
    const original = map ? originalPositionOf(map, generated) : undefined
    frames.push({ location, generated, ...(original && { original }) })
  }
  return frames
}

/** What `expectMapsTo` requires of an original position. */
export interface ExpectedOriginal {
  /** The user's file, absolute or relative to `root`, as `mentionsFile` accepts. */
  file: string
  root?: string
  /** The URL or path of the generated module: a relative source is resolved against it first. */
  mapUrl?: string
  /** 1-based line. */
  line: number
  /** 0-based column; checked only when given. */
  column?: number
  /** The file as written (`sourcesContent`); checked only when given. */
  text?: string
}

/** A URL scheme (`file:`, `webpack:`), not a Windows drive letter. */
const urlScheme = /^[A-Za-z][\w+.-]+:/

/** `source` resolved against `mapUrl` when relative. */
function resolvedSource(source: string, mapUrl: string | undefined) {
  const absolute =
    urlScheme.test(source) ||
    source.startsWith('/') ||
    /^[A-Za-z]:[\\/]/.test(source)
  if (mapUrl === undefined || absolute) {
    return source
  }
  const resolved = new URL(
    source,
    urlScheme.test(mapUrl) ? mapUrl : pathToFileURL(mapUrl),
  )
  return resolved.protocol === 'file:' ? fileURLToPath(resolved) : resolved.href
}

/** Asserts that `generated` resolves through `map` to `expected`; returns the original position. */
export function expectMapsTo(
  map: AnySourceMap,
  generated: Position,
  expected: ExpectedOriginal,
): OriginalPosition {
  const traced = traceMap(map)
  const original = originalPositionOf(traced, generated)
  const description = `generated ${generated.line}:${generated.column}`
  expect(original, `${description} has a mapping`).toBeDefined()
  const source = resolvedSource(original!.source, expected.mapUrl)
  expect(
    mentionsFile(source, expected.file, expected),
    `${description} maps to ${source}, expected ${expected.file}`,
  ).toBe(true)
  expect(
    expected.column === undefined
      ? { line: original!.line }
      : { line: original!.line, column: original!.column },
    description,
  ).toEqual(
    expected.column === undefined
      ? { line: expected.line }
      : { line: expected.line, column: expected.column },
  )
  if (expected.text !== undefined) {
    expect(
      sourceContentFor(traced, original!.source),
      `${description}: the text the map holds for ${source}`,
    ).toBe(expected.text)
  }
  return original!
}

/** An emitted JavaScript file and its map. */
export interface EmittedMap {
  file: string
  code: string
  map: LooseSourceMap
}

/** Every emitted JavaScript file under `outDir` with the map next to it (`<file>.map`). */
export async function emittedMaps(outDir: string): Promise<Array<EmittedMap>> {
  const out: Array<EmittedMap> = []
  for (const entry of await readdir(outDir, { recursive: true })) {
    if (!/\.[cm]?js$/.test(entry)) {
      continue
    }
    const file = path.join(outDir, entry)
    const map = await readFile(`${file}.map`, 'utf8').then(
      (text) => JSON.parse(text) as LooseSourceMap,
      () => undefined,
    )
    if (map) {
      out.push({ file, code: await readFile(file, 'utf8'), map })
    }
  }
  return out
}

/** Where a source of `file`'s map points (webpack's `webpack://<ns>/` stripped); a query stays. */
export function emittedSourcePath(
  source: string,
  file: string,
  root: string,
): string {
  // (the namespace: the package's name by default, scoped or not)
  const webpack = /^webpack:\/\/(?:@[^/]*\/)?[^/]*\/(.*)$/.exec(source)
  if (webpack) {
    return path.resolve(root, webpack[1]!)
  }
  if (source.startsWith('file://')) {
    // (`fileURLToPath` drops the query)
    return fileURLToPath(source) + new URL(source).search
  }
  return path.resolve(path.dirname(file), source)
}

/** Asserts that the sources naming `file` name its path alone and hold `text`; at least one does. */
export function expectNamesFileOnce(
  maps: ReadonlyArray<EmittedMap>,
  root: string,
  file: string,
  text: string,
): void {
  const named = maps.flatMap(({ file: emitted, map }) =>
    map.sources.flatMap((source, i) => {
      if (source == null) {
        return []
      }
      const at = emittedSourcePath(
        `${map.sourceRoot ?? ''}${source}`,
        emitted,
        root,
      )
      return at.split('?')[0] === file
        ? [{ at, content: map.sourcesContent?.[i] ?? null }]
        : []
    }),
  )
  expect(named.length, `a source names ${file}`).toBeGreaterThan(0)
  expect(new Set(named.map((n) => n.at))).toEqual(new Set([file]))
  for (const { content } of named) {
    expect(content).toBe(text)
  }
}
