/**
 * Header (F6): the hashbang, the comments before the first statement and
 * the directive prologue, one block, copied first into every output; an
 * annotation comment directly before the first statement is the
 * statement's (F8, `itemStart`).
 */
import type { Node, SourceFile } from 'yuku'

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
  /** The comments after the header, outside every statement, that name a JSX pragma (F8), in source order. */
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
 * An annotation comment: it belongs to the item it directly precedes (F8),
 * wherever that item goes; every other comment stays where it stands.
 */
const ANNOTATION_RE = /[#@]__(?:PURE|NO_SIDE_EFFECTS)__/

/**
 * Where the item of the statement `node` starts: at an annotation comment
 * directly before it (whitespace between), else at the node. `from`: the
 * index of a comment before the node (the file's comments are in source
 * order); returns the start and the index of the first comment after it.
 */
export function itemStart(
  file: SourceFile,
  node: Node,
  from: number,
): { start: number; next: number } {
  const comments = file.comments
  const at = statementStart(node)
  let next = from
  while (next < comments.length && comments[next]!.end <= at) {
    next++
  }
  const c = next > from ? comments[next - 1]! : undefined
  return c !== undefined &&
    file.source.slice(c.end, at).trim() === '' &&
    ANNOTATION_RE.test(c.value)
    ? { start: c.start, next }
    : { start: at, next }
}

/** Where a statement's text starts: an exported class's decorators may precede `export`, where Yuku's node starts. */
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

/** A JSX pragma's name (F8). */
const PRAGMA_RE = /@jsx(?:ImportSource|Runtime|Frag)?(?![\w$])/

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
    first === undefined ? file.source.length : itemStart(file, first, 0).start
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
