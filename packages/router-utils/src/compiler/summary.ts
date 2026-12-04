/**
 * Module summaries and the key of each export. A summary is a function of the
 * module's raw text, env-independent, holds no AST, and an export's key
 * covers only what an importer reading it can observe.
 */
import { digestOf } from './identity'
import { ownEntry } from './strings'
import { ValueAnalysis } from './values'
import type { AbstractValue, RecognizerTable } from './values'
import type { ModuleAnalysis } from './analysis'

/**
 * `local`: the binding an export reads (`*default*` for the value of an
 * `export default` expression or snapshot): two names of one binding are one
 * binding where stars join (ECMAScript ResolveExport).
 */
export type ExportFact =
  | { kind: 'local'; local: string; value: AbstractValue }
  | { kind: 'reExport'; specifier: string; fromName: string }
  | { kind: 'namespace'; specifier: string }

export interface ModuleSummary {
  exports: Record<string, ExportFact>
  /**
   * Per export, the digest of what an importer reading it observes (the
   * fact): an importer depends on the exports it reads
   * only, so another export changing leaves its plan current. Filled as
   * the exports are read (`exportKeyOf`): a module's importers read few of
   * its exports. Read through `exportKeyOf` only: an export not read yet
   * has no entry.
   */
  readonly exportKeyMemo: Record<string, string>
}

/** The binding an `export default` expression creates (no source name can spell it). */
const DEFAULT_LOCAL = '*default*'

function exportKey(f: ExportFact): string {
  return digestOf(
    f.kind === 'local'
      ? { kind: 'local', local: f.local, value: valueKey(f.value, new Map()) }
      : f,
  )
}

/**
 * The digest of a value, each value object digested once and a term from
 * its parts' digests: a value used twice is one object (`a = f(b, b)`), and
 * spelling it out in full doubles at each such use.
 */
function valueKey(v: AbstractValue, memo: Map<AbstractValue, string>): string {
  let key = memo.get(v)
  if (key === undefined) {
    const of = (x: AbstractValue) => valueKey(x, memo)
    switch (v.t) {
      case 'isoFn':
        key = digestOf({ ...v, returns: v.returns && of(v.returns) })
        break
      case 'function':
        key = digestOf({ ...v, returns: of(v.returns) })
        break
      case 'member':
        key = digestOf({ ...v, object: of(v.object) })
        break
      case 'call':
        key = digestOf({
          t: v.t,
          callee: of(v.callee),
          args: v.args.map((a) => a && of(a)),
        })
        break
      case 'join':
        key = digestOf({ t: v.t, a: of(v.a), b: of(v.b) })
        break
      default:
        key = digestOf(v)
    }
    memo.set(v, key)
  }
  return key
}

/** The key of export `name` (`ModuleSummary.exportKeyMemo`); null when the module has no such export. */
export function exportKeyOf(
  summary: ModuleSummary,
  name: string,
): string | null {
  const known = ownEntry(summary.exportKeyMemo, name)
  if (known !== undefined) {
    return known
  }
  const f = ownEntry(summary.exports, name)
  if (f === undefined) {
    return null
  }
  return (summary.exportKeyMemo[name] = exportKey(f))
}

/** Every export's key, computed now (a known package's synthetic summary). */
export function exportKeysOf(
  exports: ModuleSummary['exports'],
): ModuleSummary['exportKeyMemo'] {
  const keys: Record<string, string> = Object.create(null)
  for (const [name, f] of Object.entries(exports)) {
    keys[name] = exportKey(f)
  }
  return keys
}

export function buildSummary(
  analysis: ModuleAnalysis,
  table: RecognizerTable,
): ModuleSummary {
  const file = analysis.file
  const { declarations } = analysis
  const values = new ValueAnalysis(file, { table, declarations })
  // (an export may be named `__proto__`)
  const exportFacts: Record<string, ExportFact> = Object.create(null)
  for (const e of analysis.exports) {
    switch (e.kind) {
      case 'local': {
        if (e.typeOnly) {
          break
        }
        // an exported import binding is the binding it imports (an
        // indirect export, as `export { x } from`)
        const imp =
          e.local !== null && !e.snapshot
            ? file.bindings[e.local]?.import
            : null
        if (imp && !imp.typeOnly && imp.phase === null) {
          if (imp.kind === 'named' && imp.name !== null) {
            exportFacts[e.name] = {
              kind: 'reExport',
              specifier: imp.specifier,
              fromName: imp.name,
            }
            break
          }
          if (imp.kind === 'namespace') {
            exportFacts[e.name] = {
              kind: 'namespace',
              specifier: imp.specifier,
            }
            break
          }
        }
        let value: AbstractValue = { t: 'unknown' }
        let local = e.snapshot ? DEFAULT_LOCAL : e.name
        if (e.local !== null) {
          value = values.valueOfBinding(e.local)
          if (!e.snapshot) {
            local = file.bindings[e.local]?.name ?? e.name
          }
        }
        exportFacts[e.name] = { kind: 'local', local, value }
        break
      }
      case 'expression': {
        const stmt = file.program.body.find(
          (n) =>
            n.type === 'ExportDefaultDeclaration' && n.start === e.range.start,
        )
        const value: AbstractValue =
          stmt && stmt.type === 'ExportDefaultDeclaration'
            ? values.valueOf(stmt.declaration)
            : { t: 'unknown' }
        exportFacts.default = { kind: 'local', local: DEFAULT_LOCAL, value }
        break
      }
      case 'reExport':
        if (!e.typeOnly) {
          exportFacts[e.name] = {
            kind: 'reExport',
            specifier: e.specifier,
            fromName: e.fromName,
          }
        }
        break
      case 'namespace':
        if (!e.typeOnly) {
          exportFacts[e.name] = { kind: 'namespace', specifier: e.specifier }
        }
        break
    }
  }
  ownStrings(exportFacts)
  return { exports: exportFacts, exportKeyMemo: Object.create(null) }
}

/**
 * `s`, flat when the parser gave it: V8 keeps a substring of 13 or more
 * characters (the parser's names and specifiers) as a slice of the whole
 * text, and a fact outlives its compile: one such name would keep the
 * module's text alive.
 */
export function ownString(s: string): string {
  return s.length >= 13 ? (JSON.parse(JSON.stringify(s)) as string) : s
}

/** The fields of export facts and values that hold the parser's names and specifiers. */
const PARSER_FIELDS: ReadonlySet<string> = new Set([
  'local',
  'specifier',
  'fromName',
  'name',
])

/** Replaces, in place, each parser string of the facts with its own copy (`ownString`). */
function ownStrings(root: object): void {
  const seen = new Set<object>()
  const stack: Array<Record<string, unknown>> = [
    root as Record<string, unknown>,
  ]
  while (stack.length > 0) {
    const o = stack.pop()!
    for (const k of Object.keys(o)) {
      const v = o[k]
      if (typeof v === 'string') {
        if (PARSER_FIELDS.has(k)) {
          o[k] = ownString(v)
        }
      } else if (typeof v === 'object' && v !== null && !seen.has(v)) {
        seen.add(v)
        stack.push(v as Record<string, unknown>)
      }
    }
  }
}
