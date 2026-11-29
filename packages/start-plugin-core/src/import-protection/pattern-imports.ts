/**
 * The pattern import that brought a denied file into an environment
 * (`import.meta.glob`, `import.meta.webpackContext`, `require.context`, an
 * `import()` with a variable path), or the `require()` of its path: the
 * compiler reads none of them, so a report finds the call in the parsed raw
 * text of the importer when it is printed (a rare path: nothing of it is
 * computed while compiling; a file that does not parse gets a file-level
 * report).
 */
import path from 'node:path'
import picomatch from 'picomatch'
import {
  forEachChild,
  langFromId,
  parseModule,
  staticPropertyKey,
  unwrapExpression,
} from '@tanstack/router-utils/compiler'
import type { YukuNode as Node } from '@tanstack/router-utils/compiler'

export type PatternImportKind =
  | 'import.meta.glob'
  | 'import.meta.webpackContext'
  | 'require.context'
  /** A `require()` of a literal path (no pattern: Rolldown and Rspack bundle it as an import). */
  | 'require()'

export interface PatternImport {
  kind: PatternImportKind
  /** UTF-16 offset of the call in the importer's text. */
  offset: number
  /**
   * The string patterns of a glob's first argument, when they are literal (a
   * string or an array of strings) and relative to the importer or the root
   * (no alias, no `base` option): the patterns a negative pattern extends.
   */
  patterns: Array<string> | null
  /** `require()`: the path it requires, as written. */
  specifier?: string
}

/**
 * Whether `specifier`, required from `importer`, may be `file`: a relative
 * path naming it (with or without its extension, or its directory's index);
 * another (an alias, a package) naming its file name.
 */
function mayRequire(specifier: string, importer: string, file: string) {
  const names = (base: string) => {
    const rest = file.slice(base.length)
    return (
      file.startsWith(base) &&
      (rest === '' || /^(?:\/index)?\.[^./]+$/.test(rest))
    )
  }
  return /^\.\.?\//.test(specifier)
    ? names(path.posix.resolve(path.posix.dirname(importer), specifier))
    : names(`${path.posix.dirname(file)}/${path.posix.basename(specifier)}`) &&
        !specifier.endsWith('/')
}

/** What a report reads of an importer's parsed text. */
interface Scan {
  /** The calls that name what they import, in source order. */
  calls: Array<
    | {
        kind: 'import.meta.glob'
        offset: number
        patterns: Array<string> | null
      }
    | {
        kind: 'import.meta.webpackContext' | 'require.context'
        offset: number
        /** The directory, when it is a string literal. */
        dir: string | null
      }
    | { kind: 'require()'; offset: number; specifier: string }
  >
  /** A pattern import of any form: a call above but `require()`, an `import()` or `require()` with a variable path. */
  pattern: boolean
  /** The string literals (a specifier the importer may have written), by offset. */
  literals: Array<{ offset: number; specifier: string }>
}

/** A string literal's value, or a template's without substitutions. */
function stringOf(node: Node | null | undefined): string | null {
  const n = node && unwrapExpression(node)
  return !n
    ? null
    : n.type === 'Literal' && typeof n.value === 'string'
      ? n.value
      : n.type === 'TemplateLiteral' && n.expressions.length === 0
        ? (n.quasis[0]!.value.cooked ?? null)
        : null
}

/** A path with a variable part: a template literal with substitutions, a concatenation. */
function isVariablePath(node: Node | null | undefined): boolean {
  const n = node && unwrapExpression(node)
  return (
    !!n &&
    ((n.type === 'TemplateLiteral' && n.expressions.length > 0) ||
      (n.type === 'BinaryExpression' && n.operator === '+'))
  )
}

/**
 * The literal patterns of a glob call (`'…'` or `['…', '…']`, with options
 * written as an object without `base`); null when they are not plain.
 */
function globPatterns(
  call: Extract<Node, { type: 'CallExpression' }>,
): Array<string> | null {
  const [first, options] = call.arguments
  const list = first && unwrapExpression(first)
  const out = (list?.type === 'ArrayExpression' ? list.elements : [first]).map(
    (e) => (e && e.type !== 'SpreadElement' ? stringOf(e) : null),
  )
  const plainOptions =
    options === undefined ||
    (options.type === 'ObjectExpression' &&
      options.properties.every(
        (p) => p.type === 'Property' && staticPropertyKey(p) !== 'base',
      ))
  return plainOptions && out.every((p) => p !== null && relativePattern(p))
    ? (out as Array<string>)
    : null
}

let last: { text: string; importer: string; scan: Scan | null } | null = null

/** `importer`'s JavaScript and where it starts: its text, or each `<script>` element of a markup file (`.vue`, `.svelte`). */
function scriptsOf(
  text: string,
  importer: string,
): Array<{
  code: string
  at: number
  lang: NonNullable<ReturnType<typeof langFromId>>
}> {
  const lang = langFromId(importer)
  if (lang) {
    return [{ code: text, at: 0, lang }]
  }
  return [...text.matchAll(/(<script\b([^>]*)>)([\s\S]*?)<\/script>/g)].flatMap(
    (m) => {
      const l = langFromId(`x.${/\blang=["']?(\w+)/.exec(m[2]!)?.[1] ?? 'js'}`)
      return l ? [{ code: m[3]!, at: m.index + m[1]!.length, lang: l }] : []
    },
  )
}

/** The calls and literals of `importer`'s JavaScript (null when none parses); the last text's are kept. */
function scanOf(text: string, importer: string): Scan | null {
  if (last?.text === text && last.importer === importer) {
    return last.scan
  }
  let scan: Scan | null = null
  for (const { code, at, lang } of scriptsOf(text, importer)) {
    const parsed = parseModule(code, { lang, path: importer, semantic: false })
    if (!parsed.ok) {
      continue
    }
    const found: Scan = (scan ??= { calls: [], pattern: false, literals: [] })
    const visit = (n: Node) => {
      if (n.type === 'Literal' && typeof n.value === 'string') {
        found.literals.push({ offset: at + n.start, specifier: n.value })
      } else if (n.type === 'ImportExpression') {
        found.pattern ||= isVariablePath(n.source)
      } else if (n.type === 'CallExpression') {
        const callee = unwrapExpression(n.callee)
        const arg = n.arguments[0]
        if (callee.type === 'Identifier' && callee.name === 'require') {
          const specifier = stringOf(arg)
          if (specifier !== null) {
            found.calls.push({
              kind: 'require()',
              offset: at + callee.start,
              specifier,
            })
          }
          found.pattern ||= isVariablePath(arg)
        } else if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          callee.property.type === 'Identifier'
        ) {
          const object = unwrapExpression(callee.object)
          const meta =
            object.type === 'MetaProperty' && object.meta.name === 'import'
          const name = callee.property.name
          const offset = at + object.start
          if (meta && name === 'glob') {
            found.calls.push({
              kind: 'import.meta.glob',
              offset,
              patterns: globPatterns(n),
            })
          } else if (
            (meta && name === 'webpackContext') ||
            (object.type === 'Identifier' &&
              object.name === 'require' &&
              name === 'context')
          ) {
            found.calls.push({
              kind: meta ? 'import.meta.webpackContext' : 'require.context',
              offset,
              dir: stringOf(arg),
            })
          }
        }
      }
      forEachChild(n, visit)
    }
    visit(parsed.file.program)
    found.pattern ||= found.calls.some((c) => c.kind !== 'require()')
  }
  last = { text, importer, scan }
  return scan
}

/** Whether a pattern is one a negative pattern relative to the importer can extend. */
const relativePattern = (p: string) =>
  /^!?(?:\.\.?\/|\/)/.test(p) && !p.includes('\\')

/**
 * Whether a glob's patterns (relative to the importer, `/` the root) match
 * `file`. Matched relative to the importer's directory, so its own name is
 * never read as a pattern (`routes/(auth)/`).
 */
function globMatches(
  patterns: Array<string>,
  importer: string,
  file: string,
  root: string,
): boolean {
  const dir = path.posix.dirname(importer)
  // (a `/` pattern against the path from the root, another from the importer's directory)
  const test = (p: string) =>
    p.startsWith('/')
      ? picomatch.isMatch(path.posix.relative(root, file), p.slice(1), {
          dot: true,
        })
      : picomatch.isMatch(
          path.posix.relative(dir, file),
          path.posix.normalize(p),
          { dot: true },
        )
  return (
    patterns.some((p) => !p.startsWith('!') && test(p)) &&
    !patterns.some((p) => p.startsWith('!') && test(p.slice(1)))
  )
}

/** Whether a webpack context's directory is a literal relative one (`'./locales'`, `'.'`, `'./?raw'`) that holds `file`. */
function contextHolds(dir: string | null, importer: string, file: string) {
  if (dir === null || !/^\.\.?(?:\/|\?|$)/.test(dir)) {
    return false
  }
  const resolved = path.posix.resolve(
    path.posix.dirname(importer),
    dir.replace(/\?.*$/, ''),
  )
  return file.startsWith(`${resolved}/`)
}

/**
 * The pattern import of `importer` (its raw text) that reached `file`: the
 * literal glob whose patterns match it, the webpack context of a literal
 * directory that holds it, or the `require()` of its path. Null when no call
 * names it (a glob whose patterns are not plain, a context of another
 * directory, an `import()` with a variable path: any of several may have
 * reached it, and the report names the importer alone).
 */
export function findPatternImport(
  text: string,
  importer: string,
  file: string,
  root: string,
): PatternImport | null {
  for (const c of scanOf(text, importer)?.calls ?? []) {
    if (c.kind === 'require()') {
      if (mayRequire(c.specifier, importer, file)) {
        return {
          kind: c.kind,
          offset: c.offset,
          patterns: null,
          specifier: c.specifier,
        }
      }
    } else if (c.kind === 'import.meta.glob') {
      if (c.patterns && globMatches(c.patterns, importer, file, root)) {
        return { kind: c.kind, offset: c.offset, patterns: c.patterns }
      }
    } else if (contextHolds(c.dir, importer, file)) {
      return { kind: c.kind, offset: c.offset, patterns: null }
    }
  }
  return null
}

/**
 * Whether `importer`'s text may hold a pattern import (one that does not
 * parse may): an importer without one reached a file through an import
 * another plugin's transform added to it.
 */
export function mayHavePatternImport(text: string, importer: string): boolean {
  return scanOf(text, importer)?.pattern ?? true
}

/**
 * Whether `text` has a string literal naming `file` as `importer` imports
 * it (a path, relative or through an alias: `'./Chart.vue'`,
 * `'@/components/Chart.vue'`): an import of the file its source has.
 */
export function namesFile(
  text: string,
  importer: string,
  file: string,
): boolean {
  return literalNaming(text, importer, file) !== null
}

/**
 * The first string literal of `text` that names `file` as `importer` would
 * import it (`namesFile`), and its offset: where an importer the compiler
 * does not compile imports a marked file.
 */
export function literalNaming(
  text: string,
  importer: string,
  file: string,
): { offset: number; specifier: string } | null {
  return (
    stringLiterals(text, importer).find(
      ({ specifier }) =>
        specifier.includes('/') && mayRequire(specifier, importer, file),
    ) ?? null
  )
}

/** The string literals of `importer`'s text, by offset: the specifiers it may have written (a resolver tells which one names a file). */
export function stringLiterals(
  text: string,
  importer: string,
): Array<{ offset: number; specifier: string }> {
  return scanOf(text, importer)?.literals ?? []
}

/** `file` as a specifier relative to `importer` (`./x.ts`, `../lib/x.ts`). */
export function relativeSpecifier(importer: string, file: string): string {
  const rel = path.posix.relative(path.posix.dirname(importer), file)
  return rel.startsWith('./') || rel.startsWith('../') ? rel : `./${rel}`
}
