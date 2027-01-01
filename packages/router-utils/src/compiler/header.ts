/**
 * Header: the hashbang, the comments before the first statement and
 * the directive prologue, one block, copied first into every output; an
 * annotation comment directly before the first statement is the
 * statement's (`itemStart`).
 */
import { isLineTerminator } from './output-builder'
import type { Node, SourceFile } from '../parser'

export interface Range {
  start: number
  end: number
}

export interface Header {
  directives: Array<{ value: string; range: Range }>
  /** End of the header block: where the first statement's item starts (the source's end without one); generated imports are inserted here. */
  end: number
  /** Number of leading `program.body` statements that are directives. */
  directiveCount: number
  /** The comments after the header, outside every statement, that name a JSX pragma, in source order. */
  latePragmas: Array<Range>
}

/**
 * Whether an offset stands in one of `ranges` (a range holds its start, not
 * its end): sorted and merged once, then a binary search per offset.
 */
export function rangeCover(ranges: Iterable<Range>): (at: number) => boolean {
  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  const starts: Array<number> = []
  const ends: Array<number> = []
  for (const r of sorted) {
    const last = ends.length - 1
    if (last >= 0 && r.start <= ends[last]!) {
      ends[last] = Math.max(ends[last]!, r.end)
    } else {
      starts.push(r.start)
      ends.push(r.end)
    }
  }
  return (at) => {
    let lo = 0
    let hi = starts.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (starts[mid]! <= at) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }
    return lo > 0 && at < ends[lo - 1]!
  }
}

/**
 * An annotation comment: a bundler reads it for the code after it, on
 * whichever line.
 */
const ANNOTATION_RE = /[#@]__(?:PURE|NO_SIDE_EFFECTS)__/

/** A JSX pragma's name. */
const PRAGMA = String.raw`@jsx(?:ImportSource|Runtime|Frag)?(?![\w$])`
const PRAGMA_RE = new RegExp(PRAGMA)

/**
 * A file comment: a tool reads it for the module, not for the statement
 * after it (a license, G12; a JSX pragma). It is no statement's.
 */
const FILE_RE = new RegExp(String.raw`^!|@(?:license|preserve)|${PRAGMA}`)

/**
 * Where the item of the statement `node` starts. A comment between it
 * and the statement before it (ending at `prevEnd`) is the statement's when
 * it starts on a later line than that one ends: the item starts at the first
 * such comment that no file comment follows (`FILE_RE`). A comment on that
 * line trails it and stays, but for an annotation directly before `node`.
 * The first statement (`prevEnd` null) has the header before it: only
 * that annotation is its own. `from`: the index of a comment before the node
 * (the file's comments are in source order); returns the start and the
 * index of the first comment after it.
 */
export function itemStart(
  file: SourceFile,
  node: Node,
  from: number,
  prevEnd: number | null,
): { start: number; next: number } {
  const comments = file.comments
  const source = file.source
  const at = statementStart(node)
  let next = from
  let start = at
  let scan = prevEnd ?? 0
  let later = false
  for (; next < comments.length && comments[next]!.end <= at; next++) {
    const c = comments[next]!
    if (prevEnd === null || c.start < prevEnd) {
      continue
    }
    for (; !later && scan < c.start; scan++) {
      later = isLineTerminator(source.charCodeAt(scan))
    }
    if (!later || FILE_RE.test(c.value)) {
      start = at
    } else if (start === at) {
      start = c.start
    }
  }
  if (start === at) {
    start = annotationBefore(file, at)?.start ?? at
  }
  return { start, next }
}

/** The annotation comment (`ANNOTATION_RE`) in the run of comments directly before `at`, the code's there; a file comment ends the run. */
export function annotationBefore(file: SourceFile, at: number): Range | null {
  const comments = file.comments
  let lo = 0
  let hi = comments.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (comments[mid]!.end <= at) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  for (let i = lo - 1, end = at; i >= 0; i--) {
    const c = comments[i]!
    if (file.source.slice(c.end, end).trim() !== '' || FILE_RE.test(c.value)) {
      return null
    }
    if (ANNOTATION_RE.test(c.value)) {
      return { start: c.start, end: c.end }
    }
    end = c.start
  }
  return null
}

/** Where a statement's text starts: an exported class's decorators may precede `export`, where its node starts. */
function statementStart(node: Node): number {
  const d =
    node.type === 'ExportNamedDeclaration' ||
    node.type === 'ExportDefaultDeclaration'
      ? node.declaration
      : null
  const first = d?.type === 'ClassDeclaration' ? d.decorators[0] : undefined
  return first !== undefined && first.start < node.start
    ? first.start
    : node.start
}

export function analyzeHeader(file: SourceFile): Header {
  const body = file.program.body
  let directiveCount = 0
  while (
    directiveCount < body.length &&
    body[directiveCount]!.type === 'ExpressionStatement' &&
    typeof (body[directiveCount] as { directive?: unknown }).directive ===
      'string'
  ) {
    directiveCount++
  }
  const directives: Header['directives'] = []
  for (let i = 0; i < directiveCount; i++) {
    const d = body[i]!
    directives.push({
      value: (d as unknown as { directive: string }).directive,
      range: { start: d.start, end: d.end },
    })
  }
  const first = body[directiveCount]
  const end =
    first === undefined
      ? file.source.length
      : itemStart(file, first, 0, null).start
  const latePragmas: Array<Range> = []
  if (file.source.includes('@jsx')) {
    let si = directiveCount
    for (const c of file.comments) {
      if (c.start < end) {
        continue
      }
      while (si < body.length && body[si]!.end <= c.start) {
        si++
      }
      if (
        (si === body.length || c.end <= statementStart(body[si]!)) &&
        PRAGMA_RE.test(c.value)
      ) {
        latePragmas.push({ start: c.start, end: c.end })
      }
    }
  }
  return { directives, end, directiveCount, latePragmas }
}
