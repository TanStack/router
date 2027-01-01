/**
 * Parsing, and the questions about syntax trees with one answer for every
 * reader: the compiler core, its planners and the route generator. Nothing
 * here imports the compiler.
 */
import type { Binding, Lang, Node, SourceFile } from './parser'

export { parse, walk } from './parser'
export type {
  Binding,
  CallExpression,
  Comment,
  Expression,
  Identifier,
  Lang,
  Node,
  ObjectExpression,
  ParseError,
  Reference,
  Scope,
  SourceFile,
  VariableDeclarator,
} from './parser'

/** The string a literal or a template without substitutions spells, or null. */
export function stringValue(node: Node): string | null {
  if (node.type === 'Literal') {
    return typeof node.value === 'string' ? node.value : null
  }
  return node.type === 'TemplateLiteral' && node.expressions.length === 0
    ? node.quasis[0]!.value.cooked
    : null
}

/**
 * The name of an object property's or class member's key as written (`a`,
 * `'a'`, `1`, `['a']`, `` [`a`] ``), or null: a private name, or a computed
 * key of any other expression.
 */
export function propertyKeyName(prop: Node): string | null {
  if (
    prop.type !== 'Property' &&
    prop.type !== 'PropertyDefinition' &&
    prop.type !== 'AccessorProperty' &&
    prop.type !== 'MethodDefinition'
  ) {
    return null
  }
  const key = prop.key
  if (prop.computed) {
    return stringValue(key)
  }
  if (key.type === 'Identifier') {
    return key.name
  }
  if (key.type === 'Literal') {
    return typeof key.value === 'string' || typeof key.value === 'number'
      ? String(key.value)
      : null
  }
  return null
}

/**
 * The property a member expression reads by name (`a.b`, `<A.b>`), or null;
 * with `quoted`, also a computed string (`a['b']`, `` a[`b`] ``), as
 * `propertyKeyName` reads a key.
 */
export function staticMemberName(member: Node, quoted = false): string | null {
  if (member.type === 'JSXMemberExpression') {
    return member.property.name
  }
  if (member.type !== 'MemberExpression') {
    return null
  }
  const p = member.property
  if (!member.computed) {
    return p.type === 'Identifier' ? p.name : null
  }
  return quoted ? stringValue(p) : null
}

/** What a name declared by an import specifier stands for. */
export interface ImportedName {
  /** The import specifier. */
  node: Node
  /** The module as the declaration names it. */
  specifier: string
  /** The export it names, or null: the module's namespace. */
  name: string | null
  typeOnly: boolean
  /** `import defer * as ns`, `import source x`. */
  phase: 'defer' | 'source' | null
}

/** The import specifier declaring `binding`, or null: declared otherwise (`import x = …` included). */
export function importOf(
  file: Pick<SourceFile, 'parentOf'>,
  binding: Binding,
): ImportedName | null {
  if (binding.kind !== 'import') {
    return null
  }
  for (const local of binding.declarations) {
    const node = file.parentOf(local)
    if (
      node?.type !== 'ImportSpecifier' &&
      node?.type !== 'ImportDefaultSpecifier' &&
      node?.type !== 'ImportNamespaceSpecifier'
    ) {
      continue
    }
    const declaration = file.parentOf(node)
    if (declaration?.type !== 'ImportDeclaration') {
      continue
    }
    return {
      node,
      specifier: declaration.source.value,
      name:
        node.type === 'ImportSpecifier'
          ? moduleExportName(node.imported)
          : node.type === 'ImportDefaultSpecifier'
            ? 'default'
            : null,
      typeOnly:
        declaration.importKind === 'type' ||
        (node.type === 'ImportSpecifier' && node.importKind === 'type'),
      phase: declaration.phase,
    }
  }
  return null
}

/** The name an import or export specifier spells (`a`, `'a-b'`). */
export function moduleExportName(
  name: { name: string } | { value: string },
): string {
  return 'name' in name ? name.name : name.value
}

/** The node types `isExpressionWrapper` accepts. */
type ExpressionWrapper = Extract<
  Node,
  {
    type:
      | 'ParenthesizedExpression'
      | 'TSAsExpression'
      | 'TSSatisfiesExpression'
      | 'TSNonNullExpression'
      | 'TSTypeAssertion'
      | 'TSInstantiationExpression'
      | 'ChainExpression'
  }
>

/**
 * Whether `node` is transparent to the value it wraps: parentheses, the
 * TypeScript expression wrappers (`x as T`, `x satisfies T`, `x!`, `<T>x`,
 * `f<T>`) and the `ChainExpression` around an optional chain.
 */
export function isExpressionWrapper(node: Node): node is ExpressionWrapper {
  switch (node.type) {
    case 'ParenthesizedExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
    case 'TSTypeAssertion':
    case 'TSInstantiationExpression':
    case 'ChainExpression':
      return true
    default:
      return false
  }
}

/** The expression inside every wrapper (`isExpressionWrapper`) around `node`, or `node` itself. */
export function unwrapExpression(node: Node): Node {
  let n = node
  while (isExpressionWrapper(n)) {
    n = n.expression
  }
  return n
}

/** `node` with the wrappers around it (`isExpressionWrapper`), and the node above them (null: none). */
export function wrappedParent(
  file: Pick<SourceFile, 'parentOf'>,
  node: Node,
): [outer: Node, parent: Node | null] {
  let outer = node
  let p = file.parentOf(node)
  while (p !== null && isExpressionWrapper(p)) {
    outer = p
    p = file.parentOf(p)
  }
  return [outer, p]
}

/**
 * The script extensions, each with the language it is parsed in. Babel in the
 * router enabled JSX for every non-`.ts` file; the parser's `js` has no JSX.
 */
export const SCRIPT_EXTENSIONS: Readonly<Record<string, Lang>> = {
  ts: 'ts',
  mts: 'ts',
  cts: 'ts',
  tsx: 'tsx',
  js: 'jsx',
  mjs: 'jsx',
  cjs: 'jsx',
  jsx: 'jsx',
}

/** The language a script of this extension (`tsx`, `mjs`) is parsed in, or null: not a script. */
export function langOfExtension(ext: string): Lang | null {
  return Object.hasOwn(SCRIPT_EXTENSIONS, ext) ? SCRIPT_EXTENSIONS[ext]! : null
}
