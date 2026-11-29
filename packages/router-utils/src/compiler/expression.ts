/**
 * The one owner of "this expression goes here" (README.md, "Expression
 * boundaries"). An expression boundary is a place where one complete
 * expression renders where a different expression, or none, stood in the
 * source: a factory call replaced by the implementation it keeps
 * (`AnalysisPlan.replaceExpression`), a region rendered whole in a generated
 * position (`RegionFrag.expr`). Planners name what goes where; the renderer
 * (`freeze.ts`) asks the three questions below at each boundary, on what
 * actually rendered there, and writes the parentheses and the `(0, …)`. Statement separation stays separate (`freeze.ts`,
 * `Renderer.statementStart`): it decides whether two statements join, after
 * the wrapping.
 *
 * Three inputs, all plain integers (no Yuku node outlives the plan):
 * - the role: what the replaced occurrence was (`ROLE_*`);
 * - the destination (`Dest`): where the expression stands in the output;
 * - the shape (`Shape`): what renders inside the boundary.
 *
 * Two questions, never merged: V, value or reference (`needsValue`: the
 * source produced a value where the output would produce a reference); G,
 * grouping (`needsGroup`: parentheses, except where nothing can parse
 * differently). Both write `(`…`)` around the expression, which no
 * neighbouring character merges with; where neither writes anything, the
 * expression starts where the replaced one did and ends before what ended
 * it (`=`, `,`, `;`, a line end, a group's `)`).
 */
import { isExpressionWrapper, unwrapExpression } from './source'
import type { Node } from 'yuku'

type File = { parentOf: (node: Node) => Node | null }

// ---- roles ---------------------------------------------------------------

/** A call that returned a value, replaced by what it kept (or a generated stub): it never was a reference. */
export const ROLE_VALUE = 0
/** A reference to a binding, rendered as another reference (a captured `cb` as `props.cb`). */
export const ROLE_REFERENCE = 1
/** An expression rendered whole in a generated position: still the expression it was. */
export const ROLE_MOVED = 2
export type Role = typeof ROLE_VALUE | typeof ROLE_REFERENCE | typeof ROLE_MOVED

// ---- destinations ----------------------------------------------------------

/**
 * Where a complete expression stands, packed: how the value is used (read
 * through groups and TypeScript wrappers) and the flags below. Anywhere
 * else, G groups it.
 */
export type Dest = number

const USE_MASK = 7
const USE_CALL = 1
const USE_TAG = 2
const USE_DECORATOR = 3
const USE_DELETE = 4
const USE_TYPEOF = 5

/** Inside a group: anything stands there. */
const D_GROUPED = 1 << 3
/**
 * A declaration's initialiser outside a classic `for` head (where an `in`
 * would start a `for…in`), a generated unit's: anything but a sequence
 * stands there. Not grouped: SWC's React Refresh registers no component
 * written `const C = (() => …)`.
 */
const D_INITIALIZER = 1 << 4
/** A statement's expression: what starts with a name, `this` or a group stands there. */
const D_STATEMENT = 1 << 5
/**
 * All of a statement through the groups and TypeScript wrappers around it
 * (`x`, `(x)`, `x as T`, `<T>x`, `x!`), in a list with a directive prologue (a module, a
 * function body): what precedes it may render as nothing (a removed import,
 * a declaration only erased code read, a type the lowering erases), and a
 * string statement first in the list is a directive. A group does not
 * protect it: TypeScript's transpiler drops the parentheses around a
 * wrapper it erases, and esbuild reads `('s');` as a directive. It renders
 * as `(void x)`, which no lowering or minifier makes a string alone
 * (`statementPrefix`).
 */
const D_PROLOGUE = 1 << 6
/** A generated unit's initialiser (`const X = <here>`). */
export const DEST_INITIALIZER: Dest = D_INITIALIZER
/** A reference called or tagged (`ROLE_REFERENCE`). */
export const DEST_CALLEE: Dest = USE_CALL

// ---- shapes ----------------------------------------------------------------

/** What renders inside a boundary, packed: its reference and what G reads of it. */
export type Shape = number

const REF_MASK = 7
const REF_NONE = 0
/** An identifier bound in the module. */
export const REF_BINDING = 1
/** An identifier with no binding in the module: reading it may throw. */
const REF_FREE = 2
/** `eval`: called as itself, it evaluates in place. */
const REF_EVAL = 3
/** A member (computed, private and optional ones too): called as itself, it gets a receiver. */
export const REF_MEMBER = 4
/** Not known (a nested call's implementation, a planner's text): any of the above, valued in every use. */
const REF_UNKNOWN = 5

const S_SEQUENCE = 1 << 3
/** An identifier, or a call or member chain on one, on `this` or on a group: nothing at a statement's start reads it otherwise. */
const S_SIMPLE = 1 << 4
/** How many `new` without an argument list it starts with, nested (`new new F`: 2). */
const BARE_NEW_SHIFT = 5

/**
 * What nothing else is known of: one complete expression, no bare sequence,
 * of any reference (a planner's edit that declares no shape, a nested
 * boundary): grouped, `(0, …)` where called, deleted, decorated or under
 * `typeof`.
 */
export const SHAPE_UNKNOWN: Shape = REF_UNKNOWN
/** A planner's call on a name (a server fn's stub, an RPC), no reference. */
export const SHAPE_CALL: Shape = S_SIMPLE
/** A generated function: an arrow (`() => {}`, a throwing stub), a method's function completed by its keyword. */
export const SHAPE_FUNCTION: Shape = 0

// ---- plan time: where and what ------------------------------------------

/** The destination of the expression `node` replaces, read from the source around it. */
export function destOf(file: File, node: Node): Dest {
  const parent = file.parentOf(node)
  if (parent === null) {
    return 0
  }
  let d = 0
  switch (parent.type) {
    case 'ParenthesizedExpression':
      d = D_GROUPED
      break
    case 'ExpressionStatement':
      d = D_STATEMENT
      break
    case 'VariableDeclarator': {
      const declaration = file.parentOf(parent)
      if (
        declaration !== null &&
        file.parentOf(declaration)?.type !== 'ForStatement'
      ) {
        d = D_INITIALIZER
      }
    }
  }
  d |= valueUseOf(file, node, parent)
  return d
}

/**
 * How the value `node` gives is used, through groups and TypeScript
 * wrappers (`(f)()`, `f!()`, `f<T>()`): the `USE_*` and `D_PROLOGUE` of
 * its destination.
 */
function valueUseOf(file: File, node: Node, parent: Node): Dest {
  let n = node
  let p: Node | null = parent
  while (p !== null && isExpressionWrapper(p) && p.expression === n) {
    n = p
    p = file.parentOf(p)
  }
  if (p === null) {
    return 0
  }
  // (all of a statement once the lowering erases the wrappers around it,
  // groups too: `<T>` stands before it, so the edge is no condition)
  return p.type === 'ExpressionStatement' && inDirectiveList(file, p)
    ? D_PROLOGUE
    : useOf(p, n)
}

/** Whether the value `node` gives is called: a callee, a tag or a decorator (`valueUseOf`). */
export function isCalled(file: File, node: Node, parent: Node): boolean {
  const use = valueUseOf(file, node, parent) & USE_MASK
  return use === USE_CALL || use === USE_TAG || use === USE_DECORATOR
}

/** How `p` uses its child `n` (the replaced expression, through its wrappers). */
function useOf(p: Node, n: Node): Dest {
  switch (p.type) {
    case 'CallExpression':
      return p.callee === n ? USE_CALL : 0
    case 'TaggedTemplateExpression':
      return p.tag === n ? USE_TAG : 0
    case 'Decorator':
      return USE_DECORATOR
    case 'UnaryExpression':
      return p.operator === 'delete'
        ? USE_DELETE
        : p.operator === 'typeof'
          ? USE_TYPEOF
          : 0
    default:
      return 0
  }
}

/** Whether `statement` is in a list that starts with a directive prologue: a module or a function body. */
function inDirectiveList(file: File, statement: Node): boolean {
  const list = file.parentOf(statement)
  if (list === null || list.type === 'Program') {
    return list !== null
  }
  if (list.type !== 'BlockStatement') {
    return false
  }
  const fn = file.parentOf(list)
  return (
    fn !== null &&
    (fn.type === 'FunctionDeclaration' ||
      fn.type === 'FunctionExpression' ||
      fn.type === 'ArrowFunctionExpression')
  )
}

/**
 * The shape of the source expression `node`. `bound` says whether an
 * identifier has a binding in the module.
 */
export function shapeOf(node: Node, bound: (id: Node) => boolean): Shape {
  let s = node.type === 'SequenceExpression' ? S_SEQUENCE : 0
  let base = node
  while (base.type === 'CallExpression' || base.type === 'MemberExpression') {
    base = base.type === 'CallExpression' ? base.callee : base.object
  }
  if (
    base.type === 'Identifier' ||
    base.type === 'ThisExpression' ||
    base.type === 'ParenthesizedExpression'
  ) {
    s |= S_SIMPLE
  }
  const value = unwrapExpression(node)
  if (value.type === 'MemberExpression') {
    s |= REF_MEMBER
  } else if (value.type === 'Identifier') {
    s |=
      value.name === 'eval' ? REF_EVAL : bound(value) ? REF_BINDING : REF_FREE
  }
  // (no argument list: the node ends at its callee or its type arguments)
  for (
    let n = node;
    n.type === 'NewExpression' && (n.typeArguments ?? n.callee).end === n.end;
    n = n.callee
  ) {
    s += 1 << BARE_NEW_SHIFT
  }
  return s
}

// ---- the three questions --------------------------------------------------

/**
 * What a statement's whole expression is written behind: all of a
 * statement a directive prologue may hold (`D_PROLOGUE`) renders as `(void
 * x)`, so it is no directive whatever renders; nothing reads its value.
 * Not `(0, x)`: Rspack 2.3's SWC minifier reduces `0, 's';` to `'s';`, a
 * directive. Any operand but a simple one is grouped (`void () => {}` does
 * not parse, `void a ? b : c` runs `c`). Null: not such a statement.
 */
export function statementPrefix(dest: Dest, shape: Shape): string | null {
  if (!(dest & D_PROLOGUE)) {
    return null
  }
  return shape & S_SIMPLE ? '(void ' : '(void ('
}

/**
 * V: whether the expression renders as `(0, x)`, which yields a value: no
 * receiver, an indirect `eval`, a read that throws for an unresolvable name,
 * nothing to delete. A moved expression is the occurrence it was.
 */
export function needsValue(dest: Dest, role: Role, shape: Shape): boolean {
  const ref = shape & REF_MASK
  if (ref === REF_NONE || role === ROLE_MOVED) {
    return false
  }
  switch (dest & USE_MASK) {
    case USE_CALL:
    case USE_TAG:
      return (
        ref === REF_MEMBER ||
        ref === REF_UNKNOWN ||
        (role === ROLE_VALUE && ref === REF_EVAL)
      )
    case USE_DECORATOR:
      return ref === REF_MEMBER || ref === REF_UNKNOWN
    case USE_DELETE:
      return role === ROLE_VALUE
    case USE_TYPEOF:
      return role === ROLE_VALUE && (ref === REF_FREE || ref === REF_UNKNOWN)
    default:
      return false
  }
}

/** `needsGroup`: `(…)`. */
export const GROUP_PARENS = -1

/**
 * G: what groups the expression: nothing (0) inside a group, as an
 * initialiser (no sequence) and as a statement (a simple shape); else
 * parentheses, or the argument lists a `new` without them takes, one per
 * `new` (a count above 0): SWC 1.15.33 prints `(new Factory)()` as `new
 * Factory()`, dropping the call (tags and `new (new F)()` alike:
 * https://github.com/swc-project/swc/issues/12810). `new new F()()` is the
 * same value, but no decorator.
 */
export function needsGroup(dest: Dest, shape: Shape): number {
  if (
    dest & D_GROUPED ||
    (dest & D_INITIALIZER && !(shape & S_SEQUENCE)) ||
    (dest & D_STATEMENT && shape & S_SIMPLE)
  ) {
    return 0
  }
  const news = shape >>> BARE_NEW_SHIFT
  return news > 0 && (dest & USE_MASK) !== USE_DECORATOR ? news : GROUP_PARENS
}

/** The shape after V or G wrapped it: a group, whatever was inside. */
export const SHAPE_GROUPED: Shape = S_SIMPLE

/** `shape` with the reference a render reported for its kept node (a substituted capture, a renamed binding). */
export function withRef(shape: Shape, ref: Shape): Shape {
  return (shape & ~REF_MASK) | (ref & REF_MASK)
}
