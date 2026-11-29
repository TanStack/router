/**
 * The pattern import that brought a denied file into an environment
 * (`import.meta.glob`, `import.meta.webpackContext`, `require.context`, an
 * `import()` with a variable path), or the `require()` of its path: the
 * compiler reads none of them, so a report finds the call in the importer's
 * raw text when it is printed (a rare path: nothing of it is computed while
 * compiling).
 */
import path from 'node:path'
import picomatch from 'picomatch'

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

/** A comment or a string literal's comment-free form (`/*…*\/`, `//…`). */
const COMMENT = String.raw`\/\*[\s\S]*?\*\/`
/** `name`, or `name` in a TypeScript assertion (`(import.meta as any)`): the bundler reads the stripped code. */
const asserted = (name: string) =>
  String.raw`(?:${name}|\(\s*${name}\s*(?:!\s*)?(?:(?:as|satisfies)\s+[^()]*)?\))`
/** A string literal (its text is group 1 or 2). */
const LITERAL = String.raw`(?:'([^'\n]*)'|"([^"\n]*)")`
/** The pattern imports whose arguments can name the file they reach. */
const NAMING_SOURCE = [
  String.raw`${asserted(String.raw`import\.meta`)}\s*\.\s*glob\b`,
  String.raw`${asserted(String.raw`import\.meta`)}\s*\.\s*webpackContext\s*\(`,
  String.raw`${asserted('require')}\s*\.\s*context\s*\(`,
].join('|')
const PATTERN_SOURCE = [
  NAMING_SOURCE,
  // an import() whose path has a variable part: a template literal or a concatenation
  String.raw`import\s*\(\s*(?:${COMMENT}\s*)*(?:\x60|(?:'[^'\n]*'|"[^"\n]*")\s*\+)`,
].join('|')
/** Those pattern imports, and a require() of a literal path (not a member: `module.require`). */
const CALL_RE = new RegExp(
  String.raw`${NAMING_SOURCE}|(?<![.\w$])require\s*\(\s*${LITERAL}\s*\)`,
  'g',
)

function kindOf(call: string): PatternImportKind {
  return /\.\s*glob$/.test(call)
    ? 'import.meta.glob'
    : /\.\s*webpackContext\s*\($/.test(call)
      ? 'import.meta.webpackContext'
      : /\.\s*context\s*\($/.test(call)
        ? 'require.context'
        : 'require()'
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

/**
 * The ranges of the comments and string literals of `text` (template
 * literals whole): a call written in one is no call. Regular expression
 * literals are not told apart (a quote in one can shift the ranges).
 */
function inertRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    let end = -1
    if (c === '/' && text[i + 1] === '/') {
      end = text.indexOf('\n', i)
      end = end < 0 ? text.length : end
    } else if (c === '/' && text[i + 1] === '*') {
      end = text.indexOf('*/', i + 2)
      end = end < 0 ? text.length : end + 2
    } else if (c === "'" || c === '"' || c === '`') {
      end = i + 1
      while (end < text.length && text[end] !== c) {
        end += text[end] === '\\' ? 2 : 1
      }
      end = Math.min(text.length, end + 1)
    }
    if (end > i) {
      ranges.push([i, end])
      i = end - 1
    }
  }
  return ranges
}

const inside = (ranges: Array<[number, number]>, offset: number) =>
  ranges.some(([start, end]) => offset >= start && offset < end)

/** A JS string literal at `at` (quote included), or null. */
function stringAt(
  text: string,
  at: number,
): { value: string; end: number } | null {
  const quote = text[at]
  if (quote !== "'" && quote !== '"' && quote !== '`') {
    return null
  }
  let value = ''
  for (let i = at + 1; i < text.length; i++) {
    const c = text[i]!
    if (c === '\\') {
      // (an escape other than a quote or a backslash: not a plain pattern)
      const next = text[i + 1] ?? ''
      if (next !== quote && next !== '\\') {
        return null
      }
      value += next
      i++
    } else if (c === quote) {
      return { value, end: i + 1 }
    } else if (quote === '`' && c === '$' && text[i + 1] === '{') {
      return null
    } else {
      value += c
    }
  }
  return null
}

const skipSpace = (text: string, at: number) => {
  while (at < text.length && /\s/.test(text[at]!)) {
    at++
  }
  return at
}

/** Past a type argument list `<…>` at `at` (nested), or `at`. */
function skipTypeArguments(text: string, at: number): number {
  if (text[at] !== '<') {
    return at
  }
  let depth = 0
  for (let i = at; i < text.length; i++) {
    if (text[i] === '<') {
      depth++
    } else if (text[i] === '>' && text[i - 1] !== '=') {
      depth--
      if (depth === 0) {
        return i + 1
      }
    }
  }
  return at
}

/** Whether a pattern is one a negative pattern relative to the importer can extend. */
const relativePattern = (p: string) =>
  /^!?(?:\.\.?\/|\/)/.test(p) && !p.includes('\\')

/**
 * The literal patterns of a glob call whose `(` is at `at` (`'…'` or
 * `['…', '…']`, with no `base` option); null when they are not plain.
 */
function globPatterns(text: string, at: number): Array<string> | null {
  at = skipSpace(text, at + 1)
  const out: Array<string> = []
  const single = stringAt(text, at)
  if (single) {
    out.push(single.value)
    at = single.end
  } else if (text[at] === '[') {
    at = skipSpace(text, at + 1)
    while (text[at] !== ']') {
      const s = stringAt(text, at)
      if (!s) {
        return null
      }
      out.push(s.value)
      at = skipSpace(text, s.end)
      if (text[at] === ',') {
        at = skipSpace(text, at + 1)
      } else if (text[at] !== ']') {
        return null
      }
    }
    at++
  } else {
    return null
  }
  // the options: a `base` makes the patterns relative to another directory
  at = skipSpace(text, at)
  if (text[at] === ',') {
    const close = text.indexOf(')', at)
    if (/\bbase\s*:/.test(text.slice(at, close < 0 ? undefined : close))) {
      return null
    }
  }
  return out.every(relativePattern) ? out : null
}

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

/**
 * Whether the webpack context whose call's `(` ends at `at` reads a literal
 * relative directory (`'./locales'`, `'.'`, `'./?raw'`) that holds `file`.
 */
function contextHolds(
  text: string,
  at: number,
  importer: string,
  file: string,
): boolean {
  const dir = stringAt(text, skipSpace(text, at))
  if (!dir || !/^\.\.?(?:\/|\?|$)/.test(dir.value)) {
    return false
  }
  const resolved = path.posix.resolve(
    path.posix.dirname(importer),
    dir.value.replace(/\?.*$/, ''),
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
  const inert = inertRanges(text)
  const re = new RegExp(CALL_RE.source, 'g')
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    if (inside(inert, m.index)) {
      continue
    }
    const kind = kindOf(m[0])
    // (at `import.meta` or `require` in an assertion, not at its parenthesis)
    const offset = m.index + m[0].search(/[^\s(]/)
    if (kind === 'require()') {
      const specifier = m[1] ?? m[2]!
      if (mayRequire(specifier, importer, file)) {
        return { kind, offset, patterns: null, specifier }
      }
      continue
    }
    if (kind === 'import.meta.glob') {
      const open = skipSpace(
        text,
        skipTypeArguments(text, skipSpace(text, m.index + m[0].length)),
      )
      const patterns = text[open] === '(' ? globPatterns(text, open) : null
      if (patterns && globMatches(patterns, importer, file, root)) {
        return { kind, offset, patterns }
      }
    } else if (contextHolds(text, m.index + m[0].length, importer, file)) {
      return { kind, offset, patterns: null }
    }
  }
  return null
}

/** A `require()` whose path has a variable part (webpack and Rspack read it as a context). */
const REQUIRE_VARIABLE_RE = new RegExp(
  String.raw`\brequire\s*\(\s*(?:\x60|(?:'[^'\n]*'|"[^"\n]*")\s*\+)`,
)

/**
 * Whether `text` may hold a pattern import: any call text of one, comments
 * and strings included (a quote the tokenizer misreads, in a regular
 * expression or JSX text, hides nothing here). An importer without one
 * reached a file through an import another plugin's transform added to it.
 */
export function mayHavePatternImport(text: string): boolean {
  return new RegExp(PATTERN_SOURCE).test(text) || REQUIRE_VARIABLE_RE.test(text)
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
  for (const { offset, specifier } of stringLiterals(text)) {
    if (specifier.includes('/') && mayRequire(specifier, importer, file)) {
      return { offset, specifier }
    }
  }
  return null
}

/**
 * The quoted string literals of `text` (`'…'`, `"…"`) outside its comments
 * and template literals, by offset: the specifiers an importer may have
 * written (a resolver tells which one names a file).
 */
export function stringLiterals(
  text: string,
): Array<{ offset: number; specifier: string }> {
  const out: Array<{ offset: number; specifier: string }> = []
  for (const [start, end] of inertRanges(text)) {
    const quote = text[start]
    if ((quote === "'" || quote === '"') && text[end - 1] === quote) {
      out.push({ offset: start, specifier: text.slice(start + 1, end - 1) })
    }
  }
  return out
}

/** `file` as a specifier relative to `importer` (`./x.ts`, `../lib/x.ts`). */
export function relativeSpecifier(importer: string, file: string): string {
  const rel = path.posix.relative(path.posix.dirname(importer), file)
  return rel.startsWith('./') || rel.startsWith('../') ? rel : `./${rel}`
}
