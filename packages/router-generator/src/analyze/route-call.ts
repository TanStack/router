/**
 * The one answer to "is this file a route, and which call makes it" (design
 * 5): the route generator lists a route file as made by the router package's
 * constructor from it (`routerConstructor`), and the router plugin's planner
 * splits a listed file only when it is `ours` with nothing to repair.
 */
import {
  staticMemberName,
  unwrapExpression,
  wrappedParent,
} from '@tanstack/router-utils/syntax'
import type {
  CallExpression,
  Expression,
  Node,
  SourceFile,
  VariableDeclarator,
} from 'yuku'

/** A route file's kind, from its place in the route tree (the generator's scan). */
export type RouteFileKind = 'root' | 'file' | 'lazy'

export type RouteConstructorName =
  | 'createFileRoute'
  | 'createLazyFileRoute'
  | 'createRootRoute'
  | 'createRootRouteWithContext'

const routeConstructors: ReadonlySet<string> = new Set<
  RouteConstructorName | 'createRoute'
>([
  'createFileRoute',
  'createLazyFileRoute',
  'createRootRoute',
  'createRootRouteWithContext',
  // the constructor of code-based routes: no route file's (`code-based`)
  'createRoute',
])

/** The constructors whose first call takes the route id, and whose result takes the options. */
const curriedConstructors: ReadonlySet<string> = new Set<RouteConstructorName>([
  'createFileRoute',
  'createLazyFileRoute',
  'createRootRouteWithContext',
])

/** The constructors the generator imports when the file calls one it does not import. */
const fileConstructors: ReadonlySet<string> = new Set<RouteConstructorName>([
  'createFileRoute',
  'createLazyFileRoute',
])

/**
 * Why a file's `Route` is not a call of the router package's route
 * constructor (`routeCallOf`'s `foreign`), decided by the bindings the
 * `Route` initialiser uses.
 */
export type ForeignRoute =
  /**
   * Nothing the router package exports makes it: an app's own helper, a
   * re-export, an import, a stored route (not recognised: no diagnostic).
   */
  | { kind: 'other' }
  /**
   * The file assigns its `Route` binding (`Route = page`, in a function, by
   * destructuring, after `let Route`): what it exports is the last write's,
   * whatever its declaration makes.
   */
  | { kind: 'reassigned'; write: Node }
  /** `createFileRoute('/id')` without the call taking the options. */
  | {
      kind: 'no-options'
      constructor: RouteConstructorName
      /** The constructor as called. */
      callee: Node
      /** The call taking the route id. */
      idCall: CallExpression
    }
  /** The constructor is imported as a type only (`import type`). */
  | {
      kind: 'type-only'
      constructor: RouteConstructorName
      callee: Node
      /** The call taking the route id, when there is one. */
      idCall: CallExpression | null
    }
  /** `createRootRoute()(…)` or `createRootRouteWithContext(…)`. */
  | {
      kind: 'root-call'
      constructor: 'createRootRoute' | 'createRootRouteWithContext'
    }
  /**
   * `createRoute({ getParentRoute, path, … })`: a code-based route, whose
   * parent and path the route tree gives a listed file anyway.
   */
  | { kind: 'code-based' }
  /**
   * The initialiser uses a route constructor of the router package (itself
   * or through the file's own functions and consts), but is not its call:
   * wrapped, made in a function of the file, stored in another const or in
   * what a pattern declaring `Route` destructures, or `Route` declared more
   * than once.
   */
  | { kind: 'wrapped' }

export type RouteCall =
  /** The file has no value export named `Route`, or one declared as a function, class, enum or namespace. */
  | { kind: 'none' }
  /** The file's `Route` is not a call of the router package's route constructor. */
  | { kind: 'foreign'; reason: ForeignRoute }
  | {
      kind: 'ours'
      /** `Route = …` (or the declarator exported as `Route`). */
      declarator: VariableDeclarator
      /** The call taking the route options. */
      call: CallExpression
      /** `createFileRoute('/x')`, the call taking the route id. */
      idCall: CallExpression | null
      /** The constructor as called: an identifier or a namespace member, wrappers dropped. */
      callee: Node
      constructor: RouteConstructorName
      /** The import specifier the callee is bound to; null through a namespace or unbound. */
      specifier: Node | null
      /** The member's property of a namespace callee (`R.createFileRoute`). */
      property: Node | null
      /** The first argument of `call`, as written. */
      options: Node | undefined
      /**
       * What the generator rewrites before the route is the file's own:
       * the missing import (`import`), the options passed to the constructor
       * directly (`curry`), the constructor of another kind of route file
       * (`constructor`), or nothing.
       */
      repair: 'none' | 'import' | 'curry' | 'constructor'
    }

/** The constructor a callee is (an identifier or a namespace member), by its binding. */
function constructorOf(
  file: SourceFile,
  callee: Node,
  routerPackage: string,
): {
  name: RouteConstructorName | 'createRoute'
  specifier: Node | null
  property: Node | null
  /** Bound to `import type` (or `import { type … }`). */
  typeOnly: boolean
} | null {
  if (callee.type === 'Identifier') {
    const binding = file.referenceOf(callee)?.binding ?? null
    if (!binding) {
      // an unbound `createFileRoute`: the import is missing
      return fileConstructors.has(callee.name)
        ? {
            name: callee.name as RouteConstructorName,
            specifier: null,
            property: null,
            typeOnly: false,
          }
        : null
    }
    const imported = binding.import
    return imported &&
      imported.kind === 'named' &&
      imported.specifier === routerPackage &&
      imported.name !== null &&
      routeConstructors.has(imported.name)
      ? {
          name: imported.name as RouteConstructorName | 'createRoute',
          specifier: imported.node,
          property: null,
          typeOnly: imported.typeOnly,
        }
      : null
  }
  if (callee.type === 'MemberExpression' && !callee.computed) {
    const object = unwrapExpression(callee.object)
    const property = callee.property
    if (
      object.type !== 'Identifier' ||
      property.type !== 'Identifier' ||
      !routeConstructors.has(property.name)
    ) {
      return null
    }
    const imported = file.referenceOf(object)?.binding?.import
    return imported &&
      imported.kind === 'namespace' &&
      imported.specifier === routerPackage
      ? {
          name: property.name as RouteConstructorName | 'createRoute',
          specifier: null,
          property,
          typeOnly: imported.typeOnly,
        }
      : null
  }
  return null
}

/**
 * The string literal `node` is, through parentheses and TypeScript
 * assertions (`('/x')`, `'/x' as const`): the route id as the generator
 * keeps it up, or null.
 */
function stringLiteralOf(
  node: Node | undefined,
): (Node & { type: 'Literal'; value: string }) | null {
  const inner = node ? unwrapExpression(node) : null
  return inner?.type === 'Literal' && typeof inner.value === 'string'
    ? (inner as Node & { type: 'Literal'; value: string })
    : null
}

/**
 * A route id as written, through parentheses and TypeScript assertions: a
 * string literal or a template literal without substitutions (`` `/x` ``),
 * with its value; or null.
 */
export function routeIdLiteralOf(
  node: Node | undefined,
): { node: Node; value: string } | null {
  const literal = stringLiteralOf(node)
  if (literal) {
    return { node: literal, value: literal.value }
  }
  const inner = node ? unwrapExpression(node) : null
  if (inner?.type !== 'TemplateLiteral' || inner.expressions.length !== 0) {
    return null
  }
  const cooked = inner.quasis[0]?.value.cooked
  return typeof cooked === 'string' ? { node: inner, value: cooked } : null
}

/** The nodes of a destructuring pattern between a name it declares and its declarator. */
const patternParts: ReadonlySet<string> = new Set([
  'ObjectPattern',
  'ArrayPattern',
  'Property',
  'AssignmentPattern',
  'RestElement',
])

/** The declarations whose value is a function: a `Route` they declare is no route. */
const functionOrClass: ReadonlySet<string> = new Set([
  'FunctionDeclaration',
  'TSDeclareFunction',
  'ClassDeclaration',
])

/**
 * Where the file uses a route constructor of the router package: each
 * reference to an import of one (`createFileRoute`, any alias), or to the
 * package's namespace naming one (`R.createFileRoute`, through casts).
 */
function constructorUses(file: SourceFile, routerPackage: string): Array<Node> {
  const uses: Array<Node> = []
  for (const imported of file.imports) {
    if (
      imported.specifier !== routerPackage ||
      !imported.local ||
      !(
        imported.kind === 'namespace' ||
        (imported.kind === 'named' &&
          imported.name !== null &&
          routeConstructors.has(imported.name))
      )
    ) {
      continue
    }
    for (const reference of imported.local.references) {
      if (reference.inTypePosition) {
        continue
      }
      if (imported.kind === 'named') {
        uses.push(reference.node)
        continue
      }
      const [node, parent] = wrappedParent(file, reference.node)
      if (
        parent?.type === 'MemberExpression' &&
        parent.object.start === node.start &&
        routeConstructors.has(staticMemberName(parent) ?? '')
      ) {
        uses.push(reference.node)
      }
    }
  }
  return uses
}

/**
 * Whether the code of `nodes` uses a route constructor of the router
 * package, directly or through the file's own module-level bindings it
 * reads (a route factory of the file, `function make() { return
 * createFileRoute(…)(…) }`, a stored call, J2.10); an imported helper is
 * not followed (an app's own helper is not recognised: no diagnostic).
 */
function usesConstructorIn(
  file: SourceFile,
  nodes: ReadonlyArray<Node>,
  routerPackage: string,
): boolean {
  const uses = constructorUses(file, routerPackage)
  if (uses.length === 0) {
    return false
  }
  const rootScope = file.rootScope.id
  const statementOf = (node: Node) =>
    file.program.body.find((s) => s.start <= node.start && node.end <= s.end)
  const seen = new Set<Node>(nodes)
  const queue = [...nodes]
  for (let n = queue.pop(); n; n = queue.pop()) {
    const range = n
    if (uses.some((u) => u.start >= range.start && u.end <= range.end)) {
      return true
    }
    for (const reference of file.references) {
      const binding = reference.binding
      if (
        !binding ||
        binding.import ||
        binding.scope.id !== rootScope ||
        reference.inTypePosition
      ) {
        continue
      }
      const at = reference.node
      if (at.start < range.start || at.end > range.end) {
        continue
      }
      for (const declaration of binding.declarations) {
        const statement = statementOf(declaration)
        if (statement && !seen.has(statement)) {
          seen.add(statement)
          queue.push(statement)
        }
      }
    }
  }
  return false
}

/**
 * How a route file of `expected.kind` makes its `Route`: the call of the
 * router package's route constructor bound to its `Route` export, found by
 * the callee's binding through any TypeScript wrapper or parentheses
 * (SPEC G15), with what the generator still has to repair; or why it is not
 * one.
 */
export function routeCallOf(
  file: SourceFile,
  expected: { routerPackage: string; kind: RouteFileKind },
): RouteCall {
  const routeExport = file.exports.find(
    (e) => e.name === 'Route' && !e.typeOnly,
  )
  if (!routeExport) {
    return { kind: 'none' }
  }
  // the declarators of the binding, a destructuring pattern's included (a
  // type, interface or type namespace of the same name declares no value)
  const declarators: Array<VariableDeclarator> = []
  let otherDeclaration = false
  for (const name of routeExport.kind === 'named'
    ? (routeExport.local?.declarations ?? [])
    : []) {
    const declaration = file.parentOf(name)?.type ?? ''
    if (functionOrClass.has(declaration)) {
      // a function or class is never a route (the tree calls a route's `update`)
      return { kind: 'none' }
    }
    if (
      declaration === 'TSEnumDeclaration' ||
      declaration === 'TSModuleDeclaration'
    ) {
      otherDeclaration = true
    }
    let parent = file.parentOf(name)
    while (parent && patternParts.has(parent.type)) {
      parent = file.parentOf(parent)
    }
    if (parent?.type === 'VariableDeclarator') {
      const statement = file.parentOf(parent)
      if (statement?.type === 'VariableDeclaration' && statement.declare) {
        otherDeclaration = true
      } else {
        declarators.push(parent)
      }
    }
  }
  if (otherDeclaration && declarators.length === 0) {
    // nor is an enum, a namespace (one of types beside a const is the
    // const's) or a `declare const`, which TypeScript erases: no value to
    // export
    return { kind: 'none' }
  }
  const foreign = (reason: ForeignRoute): RouteCall => ({
    kind: 'foreign',
    reason,
  })
  /** Not the constructor's call: wrapped, made or stored in the file when the initialiser uses a constructor, else not the router's. */
  const notTheCall = () =>
    foreign({
      kind: usesConstructorIn(file, declarators, expected.routerPackage)
        ? 'wrapped'
        : 'other',
    })
  const write = routeExport.local?.references.find((r) => r.isWrite)
  if (write) {
    return foreign({ kind: 'reassigned', write: write.node })
  }
  const declarator = declarators.length === 1 ? declarators[0]! : null
  if (!declarator || declarator.id.type !== 'Identifier') {
    // re-exported, imported, destructured, declared twice...
    return notTheCall()
  }
  const init = declarator.init ? unwrapExpression(declarator.init) : null
  if (init?.type !== 'CallExpression') {
    return notTheCall()
  }

  // `createFileRoute('/id')(options)`, `createRootRoute(options)`, or the
  // malformed `createFileRoute(options)` and `createFileRoute('/id')`
  const outer = init
  const innerCallee = unwrapExpression(outer.callee)
  const curried = innerCallee.type === 'CallExpression'
  const idCall = curried ? innerCallee : null
  const callee = curried ? unwrapExpression(innerCallee.callee) : innerCallee
  const found = constructorOf(file, callee, expected.routerPackage)
  if (!found) {
    return notTheCall()
  }
  const name = found.name
  if (name === 'createRoute') {
    return foreign({ kind: 'code-based' })
  }
  // (a string or template literal, interpolated too, as the only call's
  // argument is an id: no options call)
  const first = outer.arguments[0]
  const idOnly =
    !curried &&
    first !== undefined &&
    (routeIdLiteralOf(first) !== null ||
      unwrapExpression(first as Expression).type === 'TemplateLiteral')
  if (found.typeOnly) {
    return foreign({
      kind: 'type-only',
      constructor: name,
      callee,
      idCall: idCall ?? (idOnly ? outer : null),
    })
  }
  if (name === 'createRootRoute' || name === 'createRootRouteWithContext') {
    if (curried !== curriedConstructors.has(name) || idOnly) {
      return foreign({ kind: 'root-call', constructor: name })
    }
  } else if (idOnly) {
    return foreign({
      kind: 'no-options',
      constructor: name,
      callee,
      idCall: outer,
    })
  }
  let repair: 'none' | 'import' | 'curry' | 'constructor'
  if (expected.kind === 'root') {
    repair =
      name === 'createRootRoute' || name === 'createRootRouteWithContext'
        ? 'none'
        : 'constructor'
  } else if (
    name === 'createRootRoute' ||
    name === 'createRootRouteWithContext'
  ) {
    repair = 'constructor'
  } else if (!curried) {
    repair = 'curry'
  } else if (
    name !==
    (expected.kind === 'lazy' ? 'createLazyFileRoute' : 'createFileRoute')
  ) {
    repair = 'constructor'
  } else {
    repair = 'none'
  }
  if (
    repair === 'none' &&
    found.specifier === null &&
    found.property === null
  ) {
    repair = 'import'
  }
  return {
    kind: 'ours',
    declarator,
    call: outer,
    idCall,
    callee,
    constructor: name,
    specifier: found.specifier,
    property: found.property,
    options: outer.arguments[0],
    repair,
  }
}
