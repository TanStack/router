/**
 * The declaration table: what each declaration of a name is.
 *
 * A name can have several declarations (`const X` + `type X`, `enum E` +
 * `namespace E`, a function's overloads, a reopened namespace). Each declares
 * the name in some of TypeScript's three spaces, and each either runs or is
 * erased by TypeScript. A reference names the declarations of its own space
 * (`resolve`).
 *
 * This is the one place that reads a declaration's syntax and its binding's
 * spaces to say what it means. The units, placement's removal rule, the
 * definitions below the units and the closure read it.
 */
import { staticMemberName } from '../syntax'
import { rangeCover } from './header'
import { declaredNames, namespaceName } from './source'
import type {
  Binding,
  Identifier,
  Node,
  Reference,
  Scope,
  SourceFile,
} from '../parser'
import type { Range } from './header'

export const VALUE = 1
export const TYPE = 2
export const NAMESPACE = 4

/**
 * Whether a binding has a runtime value: a type-only import (`import type
 * * as React`, `import { type X }`), an interface, a type alias or a
 * type-only namespace has none, so no value read ever binds to it (a
 * reference TypeScript erases keeps nothing alive and crosses no output).
 * Nor has the bare name of an enum's member: TypeScript writes `E.A` for it.
 */
export function hasRuntimeValue(b: Binding): boolean {
  return b.isValue && b.node?.type !== 'TSEnumMember'
}

/** Whether a declaration of the name is ambient (an overload's signature counts as one). */
const hasAmbient = (file: SourceFile, b: Binding): boolean =>
  b.declarations.some((id) => file.declarationOf(id)?.isAmbient === true)

export interface Declaration {
  /**
   * The declaring node: a declarator, a function, class, `enum`, namespace,
   * alias, interface or `import =` declaration, an import specifier. For a
   * parameter or a `catch` binding: the name.
   */
  node: Node
  /** The declared name. */
  id: Node
  /** The spaces it declares the name in; 0: those of what it imports. */
  spaces: number
  /**
   * - `definition`: it runs, and only to give the name its value;
   * - `statement`: it runs and does more (`using` disposes what it declares);
   * - `erased`: TypeScript erases it, its text is types: an alias, an
   *   interface, a namespace that holds only types, a type-only import, and a
   *   `declare` of a value (the value's own text, without code).
   */
  kind: 'definition' | 'statement' | 'erased'
}

type Row = Omit<Declaration, 'id'>

const runs = (declare: boolean | undefined): Declaration['kind'] =>
  declare === true ? 'erased' : 'definition'

/**
 * What a declaring node is; null for a node that declares nothing by itself.
 * A `VariableDeclaration` answers for its declarators.
 */
export function classify(
  file: SourceFile,
  node: Node,
  /** The binding the row is for: an inner name of `namespace A.B` has its own runtime content. */
  binding?: Binding,
  /** The statement of a declarator or an import specifier, when the caller holds it. */
  statement?: Node,
): Row | null {
  const ambient = inAmbientContext(file, node)
  switch (node.type) {
    case 'VariableDeclarator': {
      const s = statement ?? file.parentOf(node)
      return s?.type === 'VariableDeclaration'
        ? { ...classify(file, s, binding)!, node }
        : null
    }
    case 'VariableDeclaration':
      return {
        node,
        spaces: VALUE,
        kind:
          node.declare || ambient
            ? 'erased'
            : node.kind === 'var' ||
                node.kind === 'let' ||
                node.kind === 'const'
              ? 'definition'
              : 'statement',
      }
    case 'FunctionDeclaration':
    case 'TSDeclareFunction':
      // (an overload is text of the function it belongs to)
      return { node, spaces: VALUE, kind: runs(node.declare || ambient) }
    case 'ClassDeclaration':
      return {
        node,
        spaces: VALUE | TYPE,
        kind: runs(node.declare || ambient),
      }
    case 'TSEnumDeclaration':
      return {
        node,
        spaces: VALUE | TYPE | NAMESPACE,
        kind: runs(node.declare || ambient),
      }
    case 'TSModuleDeclaration': {
      // (runtime content anywhere makes every declaration of the namespace
      // the value's)
      const id = namespaceName(node)
      const value =
        node.kind === 'global'
          ? // (`declare global {}` has a value when one of its declarations
            // does, as a namespace has; tsc in program mode inlines the
            // members of a `const enum` there)
            node.body.body.some((s) => {
              const d =
                s.type === 'ExportNamedDeclaration' && s.declaration !== null
                  ? s.declaration
                  : s
              return ((classify(file, d)?.spaces ?? 0) & VALUE) !== 0
            })
          : (
              binding ?? (id === null ? null : file.bindingOf(id))
            )?.declarations.some((d) => {
              const declared = file.declarationOf(d)!
              return declared.kind === 'namespace' && declared.isValue
            }) === true
      return {
        node,
        spaces: value ? VALUE | NAMESPACE : NAMESPACE,
        kind: value ? runs(node.declare || ambient) : 'erased',
      }
    }
    case 'TSTypeAliasDeclaration':
    case 'TSInterfaceDeclaration':
      return { node, spaces: TYPE, kind: 'erased' }
    case 'TSImportEqualsDeclaration':
      return { node, spaces: 0, kind: runs(node.importKind === 'type') }
    case 'ImportSpecifier':
    case 'ImportDefaultSpecifier':
    case 'ImportNamespaceSpecifier': {
      const s = statement ?? file.parentOf(node)
      const typeOnly =
        (s?.type === 'ImportDeclaration' && s.importKind === 'type') ||
        (node.type === 'ImportSpecifier' && node.importKind === 'type')
      return { node, spaces: 0, kind: runs(typeOnly) }
    }
    default:
      return null
  }
}

/**
 * Whether an export statement or specifier exports types only: TypeScript
 * erases it. Its syntax says so (`export type { X }`, `export { type X }`,
 * `export type * from`, an `export { … }` whose specifiers all are), or what
 * it exports: a declaration the table erases (`export interface X`,
 * `export default interface X`, `export declare const x`, a namespace of
 * types), or for the specifier of a local name (`export { X }`) and for
 * `export default X`, a binding with no runtime value (a type-only import,
 * an interface, an alias).
 */
export function isTypeOnlyExport(
  file: SourceFile,
  node: Node,
  /** A declaration's binding (`classify`); a local specifier's and `export default X`'s: the binding it exports. */
  binding?: Binding | null,
): boolean {
  switch (node.type) {
    case 'ExportNamedDeclaration':
      return (
        node.exportKind === 'type' ||
        (node.declaration !== null
          ? classify(file, node.declaration, binding ?? undefined)?.kind ===
            'erased'
          : node.specifiers.length > 0 &&
            node.specifiers.every((spec) => spec.exportKind === 'type'))
      )
    case 'ExportDefaultDeclaration':
      return node.declaration.type === 'Identifier'
        ? binding != null && !hasRuntimeValue(binding)
        : classify(file, node.declaration)?.kind === 'erased'
    case 'ExportAllDeclaration':
      return node.exportKind === 'type'
    case 'ExportSpecifier':
      return (
        node.exportKind === 'type' ||
        (binding != null && !hasRuntimeValue(binding))
      )
    default:
      return false
  }
}

/** Whether a declaration stands inside `declare global {}` or `declare namespace {}`. */
function inAmbientContext(file: SourceFile, node: Node): boolean {
  for (let p = file.parentOf(node); p !== null; p = file.parentOf(p)) {
    if (p.type === 'TSModuleDeclaration') {
      if (p.declare) {
        return true
      }
    } else if (
      p.type !== 'TSModuleBlock' &&
      p.type !== 'ExportNamedDeclaration' &&
      p.type !== 'VariableDeclaration'
    ) {
      return false
    }
  }
  return false
}

/** The rows of a binding: every declaration of it (`Declarations.of` keeps them). */
function rowsOf(file: SourceFile, b: Binding): Array<Declaration> {
  return b.declarations.map((id) => {
    // up to the node that declares the name: `namespace A.B {}` declares
    // `A`, and `B` inside it; a name of a pattern is its declarator's
    let n: Node = id
    let p = file.parentOf(n)
    while (
      p !== null &&
      (p.type === 'TSQualifiedName' ||
        p.type === 'ObjectPattern' ||
        p.type === 'ArrayPattern' ||
        (p.type === 'Property' && p.value === n) ||
        (p.type === 'RestElement' && p.argument === n) ||
        (p.type === 'AssignmentPattern' && p.left === n))
    ) {
      n = p
      p = file.parentOf(n)
    }
    // (a parameter's name stands in its function's node, an enum member's
    // in the enum's: only the node's own name is declared by it)
    const own =
      p === null ? null : 'local' in p ? p.local : 'id' in p ? p.id : null
    const row = own === n ? classify(file, p!, b) : null
    return row === null
      ? { node: id, id, spaces: VALUE, kind: 'definition' }
      : { ...row, id }
  })
}

/**
 * Whether a name is ambient: no declaration of it runs, so the module holds
 * no value for it (`declare const x`, a member of `declare global {}`). A
 * definition beside a `declare` of its name is not: the name has a value
 * here, whatever comes first.
 */
export function isAmbient(file: SourceFile, b: Binding): boolean {
  return (
    hasAmbient(file, b) &&
    rowsOf(file, b).every(
      (d) => d.kind === 'erased' || (d.spaces & VALUE) === 0,
    )
  )
}

/** Whether a declaration is a definition: one answer, for placement's units and the definitions below them. */
export function isDefinition(
  file: SourceFile,
  node: Node,
  binding?: Binding,
): boolean {
  return classify(file, node, binding)?.kind === 'definition'
}

/**
 * The members a namespace declaration exports: in a dotted one (`namespace
 * A.B {}`) the name after the one `d` declares, else the names its block
 * exports (explicitly, or all it declares in an ambient one without an
 * export statement of its own).
 */
export function exportedMembers(
  file: SourceFile,
  d: Declaration,
): Array<Identifier> {
  if (d.node.type !== 'TSModuleDeclaration') {
    return []
  }
  const dotted: Array<Identifier> = []
  for (let id: Node = d.node.id; id.type === 'TSQualifiedName'; id = id.left) {
    dotted.unshift(id.right)
  }
  const next = dotted[dotted.indexOf(d.id as Identifier) + 1]
  if (next !== undefined) {
    return [next]
  }
  const block = d.node.body
  if (block?.type !== 'TSModuleBlock') {
    return []
  }
  const implicit =
    inAmbientContext(file, block) &&
    !block.body.some(
      (s) => s.type === 'ExportNamedDeclaration' && s.declaration === null,
    )
  return block.body.flatMap((s) =>
    s.type === 'ExportNamedDeclaration' && s.declaration !== null
      ? declaredNames(s.declaration)
      : implicit
        ? declaredNames(s)
        : [],
  )
}

/**
 * Whether a reference is the `M` of an `import A = N.M`: it is a name of `N`
 * there, and what the path selects is for whoever names `A`
 * (`Declarations.at`).
 */
export function isAliasedMember(file: SourceFile, ref: Reference): boolean {
  const parent = ref.isType ? file.parentOf(ref.node) : null
  return parent?.type === 'TSQualifiedName' && parent.right === ref.node
}

/** What a reference names. */
export interface Named {
  /** It names the value: the name is used, and so is what its text names. */
  value: boolean
  /**
   * The `import A = N` aliases it names for a type only, the one at the
   * reference first, then each one its chain goes through (`import B = A`);
   * null: none. Each alias was used, so its statement can leave; what the
   * statements name was not: the reference's own path says what of `N` is
   * named.
   */
  aliases: ReadonlyArray<Binding> | null
  /** The type declarations it names (an alias, an interface, a namespace that holds only types); null: none. */
  types: ReadonlyArray<Declaration> | null
  /** For a qualifier (`N.A.T`): the names after it. */
  path: ReadonlyArray<string> | null
}

const THE_VALUE: Named = { value: true, aliases: null, types: null, path: null }
const NOTHING: Named = {
  value: false,
  aliases: null,
  types: null,
  path: null,
}
const NONE: ReadonlyArray<Declaration> = []
const NO_ALIASES: ReadonlyArray<Binding> = []

export class Declarations {
  private readonly rows = new Map<Binding, ReadonlyArray<Declaration>>()
  /** Per spaces asked for. */
  private readonly named: Array<Map<Binding, Named> | undefined> = []
  /** Per `import A = N.M` binding: `N`'s binding and the names after it; null: no such alias. */
  private readonly aliases = new Map<
    Binding,
    { target: Binding; names: Array<string> } | null
  >()
  /** Whether an offset stands in an ambient declaration (`ambientAt`). */
  private ambientCover: ((at: number) => boolean) | null = null

  constructor(private readonly file: SourceFile) {}

  /**
   * Whether a reference stands in a named erased declaration: an alias's or
   * an interface's text, or an ambient declaration's (`declare const x:
   * T`). Such text is read only when its declaration is named or exported
   * (until then an alias's or an interface's body seeds nothing); every
   * other type in code that stays is erased text where it stands
   * (`removal/closure.ts`).
   */
  inNamedDeclaration(ref: Reference): boolean {
    for (
      let scope: Scope | null = ref.scope;
      scope !== null && scope !== this.file.rootScope;
      scope = scope.parent
    ) {
      const type = scope.node?.type
      if (
        type === 'TSTypeAliasDeclaration' ||
        type === 'TSInterfaceDeclaration'
      ) {
        return true
      }
    }
    return this.ambientAt(ref.node.start)
  }

  /**
   * Whether an offset stands in an ambient declaration of a value (`declare
   * const x: T`, `declare class C extends B`): text TypeScript erases, the
   * heritage too, which the parser reads by value.
   */
  ambientAt(at: number): boolean {
    if (this.ambientCover === null) {
      const ranges: Array<Range> = []
      for (const b of this.file.bindings) {
        for (const d of this.ambient(b)) {
          ranges.push(d.node)
        }
      }
      this.ambientCover = rangeCover(ranges)
    }
    return this.ambientCover(at)
  }

  /**
   * The names the module exports that have an erased declaration (it renders
   * in no output's JavaScript, as the Babel splitter's `stripTypeExports` has it): a local
   * of an export (`export interface X`, `export { X }`, `export default X`,
   * an `export declare`), or a member an exported namespace exports.
   */
  exportedErased(): Array<Binding> {
    const out: Array<Binding> = []
    const seen = new Set<Binding>()
    const add = (name: Node) => {
      const b = this.file.bindingOf(name)
      if (b === null || seen.has(b)) {
        return
      }
      seen.add(b)
      const rows = this.of(b)
      if (rows.some((d) => d.kind === 'erased')) {
        out.push(b)
      }
      for (const d of rows) {
        exportedMembers(this.file, d).forEach(add)
      }
    }
    for (const statement of this.file.program.body) {
      if (statement.type === 'ExportNamedDeclaration') {
        if (statement.declaration !== null) {
          declaredNames(statement.declaration).forEach(add)
        } else if (statement.source === null) {
          statement.specifiers.forEach((spec) => add(spec.local))
        }
      } else if (statement.type === 'ExportDefaultDeclaration') {
        const { declaration } = statement
        add(('id' in declaration && declaration.id) || declaration)
      } else if (statement.type === 'TSExportAssignment') {
        add(statement.expression)
      }
    }
    return out
  }

  /** Every declaration of a binding. */
  of(b: Binding): ReadonlyArray<Declaration> {
    let rows = this.rows.get(b)
    if (rows === undefined) {
      this.rows.set(b, (rows = rowsOf(this.file, b)))
    }
    return rows
  }

  /**
   * The declarations of a value that TypeScript erases: a `declare` of it.
   * Their text is the value's, and no output holds code for it.
   */
  ambient(b: Binding): ReadonlyArray<Declaration> {
    return hasAmbient(this.file, b)
      ? this.of(b).filter(
          (d) => d.kind === 'erased' && (d.spaces & VALUE) !== 0,
        )
      : NONE
  }

  /** The declarations a reference names: those of its space. */
  resolve(b: Binding, ref: Reference): Named {
    const space = ref.space
    return space === 'namespace'
      ? this.at(b, NAMESPACE, this.pathFrom(ref.node))
      : this.at(
          b,
          space === 'type' ? TYPE : space === 'any' ? TYPE | NAMESPACE : VALUE,
        )
  }

  /**
   * What naming `b` in the spaces `asked` names, and for a qualifier the
   * names after it (`path`). One answer per binding and spaces, but for a
   * qualifier.
   */
  at(
    b: Binding,
    asked: number,
    path: ReadonlyArray<string> | null = null,
    /** The aliases followed to get here (a cycle of them, not valid TypeScript, names the value). */
    chain: ReadonlyArray<Binding> = NO_ALIASES,
  ): Named {
    // `import A = N.M` is a name for what `N.M` names: a reference to it names
    // what the whole path selects there. Where that is a type declaration and
    // no value, the alias is named for a type only: a value declared beside
    // `N`'s namespace was not used
    const alias = asked === VALUE ? null : this.alias(b)
    if (alias !== null && !chain.includes(b)) {
      // (`import A = N` without a path names `N` in the spaces asked)
      const through =
        alias.names.length > 0 || path !== null
          ? this.at(
              alias.target,
              NAMESPACE,
              [...alias.names, ...(path ?? [])],
              [...chain, b],
            )
          : this.at(alias.target, asked, null, [...chain, b])
      return through.types === null
        ? through.value
          ? THE_VALUE
          : NOTHING
        : through.value
          ? through
          : { ...through, aliases: [b, ...(through.aliases ?? [])] }
    }
    if (!b.isType && !b.isNamespace) {
      return THE_VALUE
    }
    const rows = this.of(b)
    if (path !== null) {
      // `E.A` of an enum is the enum's member, not a member of a namespace
      // declared beside it
      return path.length === 1 && rows.some((d) => isEnumWith(d.node, path[0]!))
        ? THE_VALUE
        : naming(
            rows.filter(
              (d) =>
                d.node.type !== 'TSEnumDeclaration' && answers(d, NAMESPACE),
            ),
            path,
          )
    }
    const known = (this.named[asked] ??= new Map())
    let named = known.get(b)
    if (named === undefined) {
      let hit = rows.filter((d) => answers(d, asked))
      // (`export type { x }` of a name with no type: the value)
      if (hit.length === 0 && asked === (TYPE | NAMESPACE)) {
        hit = rows.filter((d) => answers(d, VALUE))
      }
      known.set(b, (named = naming(hit, null)))
    }
    return named
  }

  /**
   * What a qualified name names at a member of a namespace, with the names
   * `after` it: the last name is a type (the member's alias and interface),
   * or where it has none a namespace, whole; a name before the last is a
   * namespace.
   */
  member(b: Binding, after: ReadonlyArray<string>): Named {
    const type = after.length === 0 ? this.at(b, TYPE) : NOTHING
    return type.types !== null ? type : this.at(b, NAMESPACE, after)
  }

  /** What `import A = N.M` stands for, when `N` is a name of this file. */
  private alias(b: Binding): { target: Binding; names: Array<string> } | null {
    if (b.kind !== 'import' || b.declarations.length > 1) {
      return null
    }
    let alias = this.aliases.get(b)
    if (alias === undefined) {
      alias = null
      const decl = this.of(b)[0]!.node
      if (decl.type === 'TSImportEqualsDeclaration') {
        const names: Array<string> = []
        let left: Node = decl.moduleReference
        while (left.type === 'TSQualifiedName') {
          names.unshift(left.right.name)
          left = left.left
        }
        const target = this.file.referenceOf(left)?.binding ?? null
        if (target !== null && target !== b) {
          alias = { target, names }
        }
      }
      this.aliases.set(b, alias)
    }
    return alias
  }

  /** The names after a qualifier: `N.A.T` (a qualified type name, or the expression of an `extends` clause). */
  private pathFrom(node: Node): Array<string> {
    const path: Array<string> = []
    let n = node
    for (
      let q = this.file.parentOf(n);
      q !== null;
      n = q, q = this.file.parentOf(q)
    ) {
      const name =
        q.type === 'MemberExpression' && q.object === n
          ? staticMemberName(q)
          : null
      if (q.type === 'TSQualifiedName' && q.left === n) {
        path.push(q.right.name)
      } else if (name !== null) {
        path.push(name)
      } else {
        break
      }
    }
    return path
  }
}

/** Whether a declaration gives the name a value (an import: unless it is type-only). */
const isValue = (d: Declaration) =>
  d.spaces === 0 ? d.kind !== 'erased' : (d.spaces & VALUE) !== 0

/** Whether a declaration declares the name in one of `spaces` (a type-only import: in any but the value's). */
const answers = (d: Declaration, spaces: number) =>
  d.spaces === 0
    ? spaces !== VALUE || d.kind !== 'erased'
    : (d.spaces & spaces) !== 0

/**
 * What naming these declarations names: the value, and the type declarations
 * of this file among them. A type-only import is neither: a type from
 * elsewhere.
 */
function naming(
  hit: ReadonlyArray<Declaration>,
  path: ReadonlyArray<string> | null,
): Named {
  const types = hit.filter((d) => d.spaces !== 0 && !isValue(d))
  const value = hit.some(isValue)
  return types.length === 0
    ? value
      ? THE_VALUE
      : NOTHING
    : { value, aliases: null, types, path }
}

/** Whether a declaration is an enum's with a member `name`. */
function isEnumWith(decl: Node, name: string): boolean {
  return (
    decl.type === 'TSEnumDeclaration' &&
    decl.body.members.some(
      (m) =>
        (m.id.type === 'Identifier'
          ? m.id.name
          : m.id.type === 'TemplateLiteral'
            ? // (`` [`A`] ``: a key without substitutions is its cooked text)
              m.id.expressions.length === 0 && m.id.quasis[0]!.value.cooked
            : m.id.value) === name,
    )
  )
}
