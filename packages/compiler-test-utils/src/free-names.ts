/**
 * The names a module reads free (Yuku's semantic model): references that
 * resolve to no binding; type positions excluded. A name probed with
 * `typeof` anywhere in the module is not free (per module: a chunk is read
 * with `keepProbed`). A read in code that never runs (after an exit, in a
 * constant test's dead branch) is no read, except in a function that code
 * that runs calls.
 */
import { parse } from 'yuku'
import type { Node, Scope, SourceFile } from 'yuku'

export interface ModuleNames {
  /** The parser's errors, with the early errors that need scopes (a redeclaration, an export of an undeclared name). */
  errors: Array<string>
  /** Names the module reads without a binding. */
  free: Set<string>
  /** Names of which some read resolves to a binding of the module. */
  bound: Set<string>
  /** Names of which some read resolves to a top-scope binding (what a bundler places in the chunk's scope). */
  topLevel: Set<string>
  /** Names the module probes with `typeof` (not in `free`, without `keepProbed`). */
  probed: Set<string>
}

/** Reads `code` as `path`'s language implies; with `keepProbed`, `free` keeps probed names read outside `typeof`. */
export function readNames(
  code: string,
  path = 'module.js',
  options: { keepProbed?: boolean } = {},
): ModuleNames {
  const file = parse(code, {
    path,
    analyze: true,
    semanticErrors: true,
    preserveParens: false,
  })
  const free = new Set<string>()
  const bound = new Set<string>()
  const topLevel = new Set<string>()
  const probed = new Set<string>()
  for (const reference of file.references) {
    if (reference.inTypePosition) {
      continue
    }
    if (reference.binding) {
      bound.add(reference.name)
      if (reference.binding.scope.id === file.rootScope.id) {
        topLevel.add(reference.name)
      }
      continue
    }
    if (unreachable(reference.node, file)) {
      continue
    }
    const parent = file.parentOf(reference.node)
    if (parent?.type === 'UnaryExpression' && parent.operator === 'typeof') {
      probed.add(reference.name)
    } else if (
      !(reference.name === 'arguments' && inArgumentsScope(reference.scope))
    ) {
      free.add(reference.name)
    }
  }
  if (!options.keepProbed) {
    probed.forEach((name) => free.delete(name))
  }
  return {
    errors: file.diagnostics
      .filter((diagnostic) => diagnostic.severity === 'error')
      .map((diagnostic) => diagnostic.message),
    free,
    bound,
    topLevel,
    probed,
  }
}

function statementsOf(node: Node): ReadonlyArray<Node> | undefined {
  switch (node.type) {
    case 'Program':
    case 'BlockStatement':
    case 'StaticBlock':
      return node.body as ReadonlyArray<Node>
    case 'SwitchCase':
      return node.consequent as ReadonlyArray<Node>
    default:
      return undefined
  }
}

const statementLists = new WeakMap<
  Node,
  { index: Map<Node, number>; firstExit: number } | null
>()

/** Each statement list's first statement that always leaves it (`Infinity`: none), once per list. */
function statementListOf(node: Node) {
  let list = statementLists.get(node)
  if (list === undefined) {
    const statements = statementsOf(node)
    list = statements
      ? {
          index: new Map(statements.map((statement, at) => [statement, at])),
          firstExit: (() => {
            const at = statements.findIndex(exits)
            return at === -1 ? Infinity : at
          })(),
        }
      : null
    statementLists.set(node, list)
  }
  return list
}

/** The truth of a constant test (`false`, `0`, `!0`, `void 0`), if it is one. */
function constantTruth(node: Node): boolean | undefined {
  if (node.type === 'Literal') {
    return Boolean((node as { value: unknown }).value) || 'regex' in node
  }
  if (node.type === 'UnaryExpression') {
    if (node.operator === 'void') {
      return false
    }
    if (node.operator === '!') {
      const truth = constantTruth(node.argument)
      return truth === undefined ? undefined : !truth
    }
  }
  return undefined
}

/** Whether a statement always leaves its block (`return`, `throw`, …). */
function exits(node: Node): boolean {
  switch (node.type) {
    case 'ReturnStatement':
    case 'ThrowStatement':
    case 'BreakStatement':
    case 'ContinueStatement':
      return true
    case 'BlockStatement':
      return node.body.some(exits)
    case 'TryStatement':
      // (the block leaves, and so does the handler of what it throws; or
      // the `finally` leaves whatever came before)
      return (
        (exits(node.block) &&
          (node.handler === null || exits(node.handler.body))) ||
        (node.finalizer !== null && exits(node.finalizer))
      )
    case 'IfStatement': {
      const truth = constantTruth(node.test)
      return truth === true
        ? exits(node.consequent)
        : truth === false
          ? node.alternate !== null && exits(node.alternate)
          : exits(node.consequent) &&
            node.alternate !== null &&
            exits(node.alternate)
    }
    default:
      return false
  }
}

/**
 * Whether `node` is in code that never runs (see `liveDeclarations` for
 * hoisted functions). Limits: `f = other; f()` still counts `f` as called; a
 * labeled function declaration is not seen as one.
 */
function unreachable(node: Node, file: SourceFile) {
  return deadAt(node, file, () => liveDeclarations(file))
}

/** `unreachable`, with the dead-code functions that run (`live`). */
function deadAt(node: Node, file: SourceFile, live: () => ReadonlySet<Node>) {
  let child = node
  for (
    let parent = file.parentOf(child);
    parent;
    child = parent, parent = file.parentOf(parent)
  ) {
    const list = statementListOf(parent)
    // (a child outside the statements, a `case` test, runs before them)
    const index = list?.index.get(child)
    if (list && index !== undefined) {
      if (
        index > list.firstExit &&
        !(child.type === 'FunctionDeclaration' && live().has(child))
      ) {
        return true
      }
    } else if (
      parent.type === 'IfStatement' ||
      parent.type === 'ConditionalExpression'
    ) {
      const truth = constantTruth(parent.test)
      if (
        (child === parent.consequent && truth === false) ||
        (child === parent.alternate && truth === true)
      ) {
        return true
      }
    } else if (parent.type === 'LogicalExpression' && child === parent.right) {
      const truth = constantTruth(parent.left)
      if (
        (parent.operator === '&&' && truth === false) ||
        (parent.operator === '||' && truth === true)
      ) {
        return true
      }
    }
  }
  return false
}

const liveOf = new WeakMap<SourceFile, ReadonlySet<Node>>()

/**
 * The functions declared in dead code that run all the same, once per
 * module: live when referenced outside themselves from code that runs, to a
 * fixed point. A direct `eval` in live code makes every function in its
 * scopes live.
 */
function liveDeclarations(file: SourceFile): ReadonlySet<Node> {
  const known = liveOf.get(file)
  if (known) {
    return known
  }
  const live = new Set<Node>()
  liveOf.set(file, live)
  const sofar = () => live
  // The functions declared after an exit of their statement list (one
  // inside such a function is dead or not with it: `deadAt` climbs)
  const dead = file.bindings.flatMap((binding) =>
    binding.declarations.flatMap((name) => {
      const fn = file.parentOf(name)
      if (
        fn?.type !== 'FunctionDeclaration' ||
        (fn as { id?: Node | null }).id !== name
      ) {
        return []
      }
      const list = statementListOf(file.parentOf(fn)!)
      const index = list?.index.get(fn)
      return list && index !== undefined && index > list.firstExit
        ? [{ fn, binding }]
        : []
    }),
  )
  if (dead.length === 0) {
    return live
  }
  /** The direct `eval` calls, with the scopes around each. */
  const evals = file.references.flatMap((reference) => {
    if (reference.name !== 'eval' || reference.binding) {
      return []
    }
    const parent = file.parentOf(reference.node)
    return parent?.type === 'CallExpression' && parent.callee === reference.node
      ? [
          {
            node: reference.node,
            around: new Set([...reference.scope.ancestors()]),
          },
        ]
      : []
  })
  const applied = new Set<Node>()
  for (let grew = true; grew; ) {
    grew = false
    for (const call of evals) {
      if (!applied.has(call.node) && !deadAt(call.node, file, sofar)) {
        applied.add(call.node)
        for (const { fn, binding } of dead) {
          if (!live.has(fn) && call.around.has(binding.scope)) {
            live.add(fn)
            grew = true
          }
        }
      }
    }
    for (const { fn, binding } of dead) {
      if (
        !live.has(fn) &&
        binding.references.some(
          ({ node }) =>
            !(fn.start <= node.start && node.end <= fn.end) &&
            !deadAt(node, file, sofar),
        )
      ) {
        live.add(fn)
        grew = true
      }
    }
  }
  return live
}

/** Whether `arguments` in `scope` is a function's implicit one (Yuku resolves it to no binding). */
function inArgumentsScope(scope: Scope) {
  for (const ancestor of scope.ancestors()) {
    if (ancestor.kind === 'staticBlock') {
      return false
    }
    if (
      ancestor.kind === 'function' &&
      (ancestor.node.type === 'FunctionDeclaration' ||
        ancestor.node.type === 'FunctionExpression')
    ) {
      return true
    }
  }
  return false
}
