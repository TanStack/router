/**
 * Parsing. One parse with the semantic model per (env, module id, input
 * text); the `SourceFile` lives only for the compile attempt (nothing cached
 * may reach a parser object).
 */
import { childKeys, parse } from '../parser'
import { SourceText } from './output-builder'
import { ID_PART } from './strings'
import type { Identifier, Node, ParseOptions, SourceFile } from '../parser'
import type { Diagnostic } from './diagnostics'
import type { Range } from './header'

/** Whether a node is a function: declaring or evaluating it runs none of its code (a signature included). */
export function isFunction(n: Node | null): boolean {
  return (
    n !== null &&
    (n.type === 'FunctionDeclaration' ||
      n.type === 'FunctionExpression' ||
      n.type === 'ArrowFunctionExpression' ||
      n.type === 'TSDeclareFunction' ||
      n.type === 'TSEmptyBodyFunctionExpression')
  )
}

type ParsedModule =
  | { ok: true; file: SourceFile; source: SourceText }
  | { ok: false; source: SourceText; diagnostics: Array<Diagnostic> }

export function parseModule(code: string, opts: ParseOptions): ParsedModule {
  const source = new SourceText(code)
  const parsed = parse(code, opts)
  if (parsed.ok) {
    return { ok: true, file: parsed.file, source }
  }
  return {
    ok: false,
    source,
    diagnostics: parsed.errors.map(({ message, start, end }) => ({
      severity: 'error' as const,
      message,
      range: { start, end },
      by: 'parse',
    })),
  }
}

/** Calls `fn` on each child node of `node`, in source order. */
export function forEachChild(node: Node, fn: (child: Node) => void): void {
  const fields = node as unknown as Record<string, unknown>
  for (const key of childKeys[node.type] ?? []) {
    const value = fields[key] as Node | ReadonlyArray<Node | null> | null
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== null) {
          fn(item)
        }
      }
    } else if (value != null) {
      fn(value as Node)
    }
  }
}

/** The identifiers a binding pattern declares, in source order. */
export function patternIdentifiers(p: Node): Array<Identifier> {
  switch (p.type) {
    case 'Identifier':
      return [p]
    case 'ArrayPattern':
      return p.elements.flatMap((e) => (e ? patternIdentifiers(e) : []))
    case 'ObjectPattern':
      return p.properties.flatMap((prop) =>
        prop.type === 'RestElement'
          ? patternIdentifiers(prop.argument)
          : patternIdentifiers(prop.value),
      )
    case 'AssignmentPattern':
      return patternIdentifiers(p.left)
    case 'RestElement':
      return patternIdentifiers(p.argument)
    default:
      return []
  }
}

const IDENTIFIER_NAME = new RegExp(
  String.raw`(?:${ID_PART}|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]+\})+`,
  'uy',
)

/**
 * The range of a binding's name as written: an identifier's own range holds
 * its annotation (`comp: FC`, `b!: T`, as in every TypeScript AST) and an
 * escaped name is longer than its value.
 */
export function bindingNameRange(code: string, id: Identifier): Range {
  if (id.end - id.start === id.name.length) {
    return { start: id.start, end: id.end }
  }
  IDENTIFIER_NAME.lastIndex = id.start
  IDENTIFIER_NAME.test(code)
  return { start: id.start, end: IDENTIFIER_NAME.lastIndex }
}

/** The name a namespace declares: `A` of `namespace A` and of `namespace A.B.C`; a `declare module 'x'` and a `declare global` have none. */
export function namespaceName(
  decl: Extract<Node, { type: 'TSModuleDeclaration' }>,
): Identifier | null {
  if (decl.kind === 'global') {
    return null
  }
  let id: Node = decl.id
  while (id.type === 'TSQualifiedName') {
    id = id.left
  }
  return id.type === 'Identifier' ? id : null
}

/** The offset of the next token at or after `pos` (past whitespace and comments), or the end of the code. */
export function nextToken(code: string, pos: number): number {
  let i = pos
  while (i < code.length) {
    const c = code[i]!
    if (/\s/.test(c)) {
      i++
    } else if (code.startsWith('//', i)) {
      const nl = code.slice(i).search(/[\n\r\u2028\u2029]/)
      i = nl === -1 ? code.length : i + nl
    } else if (code.startsWith('/*', i)) {
      const close = code.indexOf('*/', i + 2)
      i = close === -1 ? code.length : close + 2
    } else {
      break
    }
  }
  return i
}

/** The names a declaration statement declares. */
export function declaredNames(decl: Node): Array<Identifier> {
  switch (decl.type) {
    case 'VariableDeclaration': {
      const out: Array<Identifier> = []
      for (const d of decl.declarations) {
        for (const id of patternIdentifiers(d.id)) {
          out.push(id)
        }
      }
      return out
    }
    case 'FunctionDeclaration':
    case 'TSDeclareFunction':
    case 'ClassDeclaration':
    case 'TSEnumDeclaration':
    case 'TSTypeAliasDeclaration':
    case 'TSInterfaceDeclaration':
      return decl.id ? [decl.id] : []
    case 'TSImportEqualsDeclaration':
      return [decl.id]
    case 'TSModuleDeclaration': {
      const id = namespaceName(decl)
      return id === null ? [] : [id]
    }
    default:
      return []
  }
}
