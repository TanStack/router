/**
 * Questions about Yuku syntax trees with one answer for every reader: the
 * compiler core, its planners and the route generator. Yuku only: nothing
 * here imports the compiler.
 */
import type { Node, SourceFile } from 'yuku'

export type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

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
    if (key.type === 'Literal' && typeof key.value === 'string') {
      return key.value
    }
    if (key.type === 'TemplateLiteral' && key.expressions.length === 0) {
      return key.quasis[0]!.value.cooked ?? null
    }
    return null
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
  if (!quoted) {
    return null
  }
  if (p.type === 'Literal' && typeof p.value === 'string') {
    return p.value
  }
  if (p.type === 'TemplateLiteral' && p.expressions.length === 0) {
    return p.quasis[0]!.value.cooked ?? null
  }
  return null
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
 * `f<T>`) and the `ChainExpression` around an optional chain. Yuku's own
 * `unwrap` stops at instantiation expressions and chains.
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
 * The script extensions, each with the language Yuku parses it in. Babel in
 * the router enabled JSX for every non-`.ts` file; Yuku's `js` has no JSX.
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

/** The language Yuku parses a script of this extension (`tsx`, `mjs`) in, or null: not a script. */
export function langOfExtension(ext: string): Lang | null {
  return Object.hasOwn(SCRIPT_EXTENSIONS, ext) ? SCRIPT_EXTENSIONS[ext]! : null
}
