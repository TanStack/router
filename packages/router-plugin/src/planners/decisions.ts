/**
 * Split decisions of a route module for one planning round, as the Babel splitter makes
 * them: which options move to which chunk, and
 * which `deleteNodes` erases. The router planner computes them once per round: its
 * split part applies them, its HMR part hoists only what stays.
 */
import {
  isExpressionWrapper,
  patternIdentifiers,
  propertyKeyName,
  unwrapExpression,
  walk,
  walkMoved,
} from '@tanstack/router-utils/compiler'
import { groupingsProblem } from '../core/config'
import { splitRouteIdentNodes } from '../core/constants'
import { ROUTER_PLANNER } from './config'
import {
  boundValueOf,
  chainSoleUse,
  describeOptions,
  identifierSymbol,
  isAlreadyLazy,
  isFallbackLiteral,
} from './route'
import type { RouteModuleInfo, RouteOption } from './route'
import type { RouterPlannerConfig } from './config'
import type { CodeSplitGroupings } from '../core/constants'
import type {
  Diagnostic,
  PlanContext,
  Range,
  SymbolId,
  Unit,
} from '@tanstack/router-utils/compiler'
import type { Node, ObjectExpression } from 'yuku'

type SplitShape = 'init' | 'shorthand' | 'method'

export interface SplitDecision {
  /** The route option (`component`, `loader`, …): the chunk exports the value under this name. */
  key: string
  /** The chunk's group: its options, sorted, joined by `~` (`component~loader`; its `tsr-split` query joins them by `---`). */
  groupKey: string
  shape: SplitShape
  /**
   * The region claimed by the chunk (replaced by the lazy wrapper in the
   * route module); a method's: its function, from its parameters on.
   */
  region: Range
  /** The value node (a method's function). */
  valueNode: Node
  /** The property (`loader() {…}`, `component: …`). */
  property: Node
  /** The key as written, for whole-property placeholders (a shorthand's: `component: …`). */
  keyText: string
  /** The module binding a shorthand denotes. */
  shorthandSym: SymbolId | null
}

export interface SplitPlan {
  decisions: Array<SplitDecision>
  warnings: Array<Diagnostic>
  /** Options the splitter deletes in the env output (`deleteNodes`). */
  deleted: Array<RouteOption>
  /**
   * The deleted options written after a spread or a computed key that may
   * hold them: they stay as `undefined`, or removing them would let that value win.
   */
  shadowing: ReadonlySet<RouteOption>
  /** The module bindings chunks import from the route module (`chunkImportsOnMain`); empty when nothing is split. */
  imported: ReadonlySet<SymbolId>
  /** The names the Babel splitter shares (`sharedNamesOnMain`), a subset of `imported`. */
  shared: ReadonlySet<SymbolId>
}

/** The options the router planner splits: the components and the loader, values the router calls later. */
const SPLITTABLE_KEYS: ReadonlyArray<string> = splitRouteIdentNodes

/** The splittable options that are components (every one but `loader`). */
export const COMPONENT_KEYS: ReadonlyArray<string> = SPLITTABLE_KEYS.filter(
  (key) => key !== 'loader',
)

/** A group's key: its options sorted (every grouping is checked: each option once, a splittable one, `groupingsProblem`). */
function groupKeyOf(group: ReadonlyArray<string>): string {
  return [...group].sort().join('~')
}

/** The options of a group key (`groupKeyOf`): what a split output (its derived value) holds. */
export function groupOptionsOf(groupKey: string): Array<string> {
  return groupKey.split('~')
}

function effectiveGroupings(
  ctx: PlanContext,
  cfg: RouterPlannerConfig,
  route: RouteModuleInfo,
  warnings: Array<Diagnostic>,
): CodeSplitGroupings {
  // (the route file's own groupings are checked where they are read)
  if (route.fileGroupings) {
    return route.fileGroupings
  }
  if (cfg.splitBehavior) {
    const fromPlugin = cfg.splitBehavior({ routeId: route.routeId })
    if (fromPlugin) {
      const problem = groupingsProblem(fromPlugin)
      if (problem !== null) {
        warnings.push({
          severity: 'error',
          message: `[tanstack-router] The groupings \`codeSplittingOptions.splitBehavior\` returns for ${ctx.displayPath} (route ${JSON.stringify(route.routeId)}): ${problem}.`,
          by: ROUTER_PLANNER,
          code: 'groupings-invalid',
        })
        return cfg.defaultGroupings
      }
      return fromPlugin
    }
  }
  // `[]` splits nothing unless `splitBehavior` or the route says so (as
  // before this compiler: `defaultBehavior || default`)
  return cfg.defaultGroupings
}

/** The `function` keyword (with `async` and `*`) a method's function needs as a function expression. */
export function methodPrefixOf(fn: Node): string {
  if (fn.type !== 'FunctionExpression') {
    return ''
  }
  return `${fn.async ? 'async ' : ''}function${fn.generator ? '*' : ''} `
}

/**
 * Whether a spread or computed route option provably holds none of
 * `deleteNodes`: a spread of a module object literal of static keys that
 * nothing else references, or a computed key naming a module string const.
 */
function hidesNoDeletedOption(
  ctx: PlanContext,
  option: RouteOption,
  deleteNodes: ReadonlySet<string>,
): boolean {
  const ref =
    option.kind === 'spread'
      ? option.value
      : (option.prop as { key?: Node }).key
  if (!ref) {
    return false
  }
  // a module const, or a chain of consts naming one
  const { node: init, syms } = boundValueOf(ctx, ref)
  if (syms.length === 0) {
    return false
  }
  if (option.kind !== 'spread') {
    return (
      init.type === 'Literal' &&
      typeof init.value === 'string' &&
      !deleteNodes.has(init.value)
    )
  }
  if (init.type !== 'ObjectExpression' || !chainSoleUse(ctx, syms)) {
    return false
  }
  return (init.properties as Array<Node>).every((p) => {
    const key = p.type === 'Property' && !p.computed ? propertyKeyName(p) : null
    return key !== null && !deleteNodes.has(key)
  })
}

const none: ReadonlySet<SymbolId> = new Set()

/** The split plan of a recognised route in this planning round. */
export function splitPlanOf(
  ctx: PlanContext,
  cfg: RouterPlannerConfig,
  route: RouteModuleInfo,
): SplitPlan {
  const warnings: Array<Diagnostic> = [...route.warnings]
  const file = ctx.displayPath
  const decisions: Array<SplitDecision> = []
  const deleted: Array<RouteOption> = []
  const shadowing = new Set<RouteOption>()
  const deleteNodes = new Set(cfg.deleteNodes)
  // root routes are never split: their components render on every page or on
  // error and not-found responses, where a lazy chunk only adds a round trip
  // (and the manifest preloads it on every page anyway)
  const splitting = cfg.split && route.kind === 'file'
  const groupings = splitting
    ? effectiveGroupings(ctx, cfg, route, warnings)
    : []

  const deletedNames = () => [...deleteNodes].map((k) => `\`${k}\``).join(', ')
  const are = () => (deleteNodes.size === 1 ? 'is' : 'are')

  if (route.options.kind === 'opaque') {
    if (splitting || deleteNodes.size > 0) {
      const how =
        route.options.reason === 'imported'
          ? 'imported from another module'
          : route.options.reason === 'call'
            ? 'returned by a call'
            : route.options.reason === 'shared'
              ? 'also used outside the route call'
              : route.options.reason === 'reassigned'
                ? 'in a variable that is reassigned'
                : 'not an object literal'
      // (the call of the file's kind; a root or lazy route file is never
      // split, so its report says only what applies)
      const call =
        route.kind === 'root'
          ? 'createRootRoute'
          : route.kind === 'lazy'
            ? 'createLazyFileRoute(path)'
            : 'createFileRoute(path)'
      const lost = [
        splitting && 'they are not code-split',
        deleteNodes.size > 0 &&
          `${deletedNames()} in them ${are()} not removed, so any server code in them ships to the client`,
      ].filter(Boolean)
      const fix =
        route.options.reason === 'reassigned'
          ? `Declare them with \`const\` and never reassign them (\`const options = { component${deleteNodes.size > 0 ? ', server' : ', …'} }\`).`
          : route.options.reason === 'shared'
            ? `Write them as an object literal in the call (\`${call}({ component${deleteNodes.size > 0 ? ', server' : ', …'} })\`), or use their object nowhere else.`
            : deleteNodes.size > 0
              ? `Write the route options as an object literal in the route file, with what to split or remove as its properties (\`${call}({ component, server })\`).`
              : `Write them as an object literal in the call (\`${call}({ component, … })\`).`
      warnings.push({
        severity: 'warning',
        code: 'options-opaque',
        by: ROUTER_PLANNER,
        message: `[tanstack-router] The route options of ${file} are ${how}, so the compiler cannot read them: ${lost.join(', and ')}. ${fix}`,
        range: {
          start: route.optionsCall.start,
          end: route.optionsCall.end,
        },
      })
    }
    return {
      decisions,
      warnings,
      deleted,
      shadowing,
      imported: none,
      shared: none,
    }
  }

  let afterUnread = false
  for (const option of route.props) {
    // (a spread, or a computed key the compiler cannot read)
    if (option.key === null) {
      if (
        deleteNodes.size > 0 &&
        !hidesNoDeletedOption(ctx, option, deleteNodes)
      ) {
        // what the compiler cannot read builds, and is the user's responsibility (J2.8)
        afterUnread = true
        warnings.push({
          severity: 'warning',
          code: 'options-unread',
          by: ROUTER_PLANNER,
          message:
            option.kind === 'spread'
              ? `[tanstack-router] ${file} spreads route options, which the compiler cannot read. If the spread holds ${listOf([...deleteNodes], 'or')}, ${deleteNodes.size === 1 ? 'it stays' : 'they stay'} in client code, and any server code in ${deleteNodes.size === 1 ? 'it' : 'them'} ships to the client${splitting ? '; what the spread holds is not code-split either' : ''}. Write those options as properties of this object, and take them out of the spread's object: a property written here does not remove the spread's.`
              : `[tanstack-router] ${file} computes a route option's key: that option is not code-split, and it is not removed if it names ${deletedNames()}, so any server code in it ships to the client. Write the key literally.`,
          range: { start: option.prop.start, end: option.prop.end },
        })
      }
      continue
    }
    if (deleteNodes.has(option.key)) {
      deleted.push(option)
      if (afterUnread) {
        shadowing.add(option)
      }
    }
  }

  if (!splitting) {
    return {
      decisions,
      warnings,
      deleted,
      shadowing,
      imported: none,
      shared: none,
    }
  }

  /** Exported bindings named as a split option's value: not split (the Babel splitter's one warning). */
  const exported: Array<string> = []
  let exportedAt: Range | undefined
  for (const group of groupings) {
    const groupKey = groupKeyOf(group)
    for (const key of group) {
      if (deleteNodes.has(key)) {
        continue
      }
      // a plain property (`key: value`, `{ key }`) or a method, split as
      // the function expression with its body would be (#8623); an
      // accessor, a spread or a computed key stays as written, as in the Babel splitter
      const option = route.props.find(
        (p) =>
          p.key === key &&
          (p.kind === 'init' || p.kind === 'shorthand' || p.kind === 'method'),
      )
      if (!option || option.value === null) {
        continue
      }
      // a loader written as an object literal: its `handler` splits in its
      // place, by the rules below; the object stays
      const object = objectLoaderOf(option)
      const target = object ? loaderHandlerOf(ctx, object) : option
      if (!target || target.value === null) {
        continue
      }
      const value = withoutParens(target.value)
      // (the parent's option applies, through a TypeScript wrapper too; a
      // lazy wrapper the route wrote stays)
      if (
        isFallbackLiteral(unwrapExpression(value)) ||
        isAlreadyLazy(ctx, route.routerPackage, value)
      ) {
        continue
      }
      const exportedBy = exportAsOnMain(ctx, value)
      if (exportedBy) {
        // the route file keeps exporting it: splitting it would only move a
        // re-export (the Babel splitter leaves it, with a warning at what to edit: the
        // first export)
        const name = (value as Node & { name: string }).name
        // (one binding two options name is listed once)
        if (!exported.includes(name)) {
          exported.push(name)
        }
        exportedAt ??= { start: exportedBy.start, end: exportedBy.end }
        continue
      }
      if (
        object === null &&
        key === 'loader' &&
        boundValueOf(ctx, value).node.type === 'ObjectExpression'
      ) {
        // an object-form loader the route names (`loader: loaderObject`):
        // the router reads its keys when the route loads, so it stays
        continue
      }
      const valueSym = identifierSymbol(ctx, value)
      if (
        !splitOnMain(ctx, value) ||
        assignsWhatItImports(ctx, value, valueSym)
      ) {
        continue
      }
      // the chunk claims and declares the bare value (so React Refresh
      // registers a function); a cast around it stays in the route module,
      // around the placeholder (`lazyFn(…) as any`)
      const inner = claimedValueOf(value)
      const own = ownThisOf(ctx, inner)
      if (own !== null) {
        warnings.push({
          severity: 'warning',
          code: 'split-this',
          by: ROUTER_PLANNER,
          message:
            own === 'this'
              ? `[tanstack-router] The \`${key}\` option of ${file} uses \`this\`, so it is not code-split (splitting can change what \`this\` refers to). Use an arrow function or avoid \`this\` to split it.`
              : `[tanstack-router] The \`${key}\` option of ${file} uses \`super\`, so it is not code-split (split, it would no longer be a method of the route options). Avoid \`super\` to split it.`,
          range: { start: target.prop.start, end: target.prop.end },
        })
        continue
      }
      const shorthand = target.kind === 'shorthand'
      const region = shorthand
        ? { start: target.prop.start, end: target.prop.end }
        : { start: inner.start, end: inner.end }
      // another planner already puts something at exactly this text's place
      // in the route module: the chunk cannot take it as well, and the
      // option keeps working there, silently (only Start's server hoists a
      // server fn written in place: the client splits it, so nothing the
      // user would change is lost)
      if (ctx.rewrites.view('env').placeholderAt(region)) {
        continue
      }
      decisions.push({
        key,
        groupKey,
        shape: shorthand
          ? 'shorthand'
          : target.kind === 'method'
            ? 'method'
            : 'init',
        region,
        valueNode: value,
        property: target.prop,
        keyText: target.keyText,
        shorthandSym: shorthand ? valueSym : null,
      })
    }
  }
  if (exported.length > 0) {
    warnings.push({
      severity: 'warning',
      code: 'exported-not-split',
      by: ROUTER_PLANNER,
      message:
        exported.length === 1
          ? `[tanstack-router] \`${exported[0]}\` stays in the route module because ${file} exports it. To split it, remove its export, or move it to another module and import it here.`
          : `[tanstack-router] ${listOf(exported)} stay in the route module because ${file} exports them. To split them, remove their exports, or move them to another module and import them here.`,
      range: exportedAt,
    })
  }
  return {
    decisions,
    warnings,
    deleted,
    shadowing,
    ...(decisions.length > 0
      ? chunkImportsOnMain(ctx, route, groupings, decisions)
      : { imported: none, shared: none }),
  }
}

/**
 * The object literal of a `loader` written in object form (`loader: {
 * handler, staleReloadMode }`, #8753), parentheses and TypeScript wrappers
 * around it (`{ … } as const`) included; null for any other option or value.
 */
function objectLoaderOf(option: RouteOption): ObjectExpression | null {
  if (option.key !== 'loader' || option.kind !== 'init' || !option.value) {
    return null
  }
  const object = unwrapExpression(option.value)
  return object.type === 'ObjectExpression' ? object : null
}

/**
 * The property of an object-form loader that splits in the loader's place:
 * its last `handler`, written as a plain property, a shorthand or a
 * method, when no spread or computed key of unknown name follows it (its
 * value could replace the handler). Null: the loader stays in the route
 * module as written. Its value then goes through every rule of a
 * function-valued loader; the object and its other keys stay in the route
 * module, where the router reads them when the route loads.
 */
function loaderHandlerOf(
  ctx: PlanContext,
  object: ObjectExpression,
): RouteOption | null {
  const props = describeOptions(ctx, object)
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i]!
    // (a spread, or a computed key the compiler cannot read)
    if (p.key === null) {
      return null
    }
    if (p.key === 'handler') {
      return p.kind === 'init' || p.kind === 'shorthand' || p.kind === 'method'
        ? p
        : null
    }
  }
  return null
}

/** The value inside its parentheses (the Babel splitter's parser keeps none). */
function withoutParens(value: Node): Node {
  let v = value
  while (v.type === 'ParenthesizedExpression') {
    v = v.expression
  }
  return v
}

/**
 * The node a chunk claims for a split value: the value inside its wrappers,
 * or, for a sequence (`(0, a.b) as any`), its innermost parentheses, without
 * which the chunk's `const X = 0, a.b` would declare a second binding instead
 * of evaluating the sequence. A sequence under a wrapper always has them.
 */
export function claimedValueOf(value: Node): Node {
  let parens: Node | null = null
  let n = value
  while (isExpressionWrapper(n)) {
    if (n.type === 'ParenthesizedExpression') {
      parens = n
    }
    n = n.expression
  }
  return n.type === 'SequenceExpression' && parens !== null ? parens : n
}

/** `\`a\``, `\`a\` and \`b\``, `\`a\`, \`b\` and \`c\`` (or with `or`). */
function listOf(
  names: ReadonlyArray<string>,
  conjunction: 'and' | 'or' = 'and',
): string {
  const quoted = names.map((name) => `\`${name}\``)
  return quoted.length === 1
    ? quoted[0]!
    : `${quoted.slice(0, -1).join(', ')} ${conjunction} ${quoted.at(-1)}`
}

/**
 * The Babel splitter's `hasExport(ast, value)`, called by `compileCodeSplitReferenceRoute`
 * on a value that is a bare identifier only (an `as any` around it is split):
 * a top-level `export const|let|var` declares the name (patterns included),
 * `export function name`, `export default function name` or `export default
 * name`. By name, as the Babel splitter compares them; not `export { name }`, not
 * `export class`. The export statement that does, or undefined.
 */
function exportAsOnMain(ctx: PlanContext, value: Node): Node | undefined {
  if (value.type !== 'Identifier') {
    return undefined
  }
  const { name } = value
  return ctx.t1.items.find(({ node }) => {
    if (node.type === 'ExportNamedDeclaration') {
      const d = node.declaration
      return (
        (d?.type === 'VariableDeclaration' &&
          (d.declarations as Array<Node>).some(
            (decl) =>
              decl.type === 'VariableDeclarator' &&
              patternIdentifiers(decl.id).some((id) => id.name === name),
          )) ||
        (d?.type === 'FunctionDeclaration' && d.id?.name === name)
      )
    }
    if (node.type === 'ExportDefaultDeclaration') {
      const d = node.declaration
      return (
        (d.type === 'Identifier' && d.name === name) ||
        (d.type === 'FunctionDeclaration' && d.id?.name === name)
      )
    }
    return false
  })?.node
}

/**
 * Whether the Babel splitter gives the chunk this value: the cases of
 * `compileCodeSplitVirtualRoute`'s switch on `splitNode`, which compiles
 * them; on every other case it throws (or exports a name the chunk does
 * not declare), so the option stays in the route module here, silently.
 * One place, so the policy (unsplit, or an error) can change in one edit.
 */
function splitOnMain(ctx: PlanContext, value: Node): boolean {
  // `while (t.isIdentifier(splitNode)) splitNode = binding?.path.node`:
  // the declaration Babel binds the module-level name to (one step)
  const node = value.type === 'Identifier' ? babelBinding(ctx, value) : value
  // the cases, in the Babel splitter's order: `t.isFunctionDeclaration` (kept under its
  // name), `t.isFunctionExpression || t.isArrowFunctionExpression`,
  // `t.isImportSpecifier || t.isImportDefaultSpecifier`,
  // `t.isVariableDeclarator` (an identifier or an object pattern),
  // `t.isCallExpression` (printed and parsed again without the JSX and
  // TypeScript syntax plugins), `t.isConditionalExpression`,
  // `t.isTSAsExpression`
  switch (node?.type) {
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
    case 'ImportSpecifier':
    case 'ImportDefaultSpecifier':
    case 'ConditionalExpression':
    case 'TSAsExpression':
      return true
    case 'VariableDeclarator':
      return node.id.type === 'Identifier' || node.id.type === 'ObjectPattern'
    case 'CallExpression':
      return !containsSyntax(node, /^(JSX|TS)/)
    default:
      return false
  }
}

/**
 * Whether a function value (a function expression, a method's function)
 * uses its own `this` or `super` (#8688): splitting can change what they
 * refer to (a split chunk's lazy wrapper calls the function its own way;
 * `super` needs the options object as its home), so the option stays in
 * the route module, and route HMR does not hoist such a method out of it.
 * Its own, as the language scopes them (`walkMoved` on its parameters and
 * body): a nested class's `extends`, computed keys and decorators, a
 * parameter's decorators included, are evaluated in the function and count;
 * `<this.Foo />` is a `this`; `typeof this` in a type is no use. An arrow
 * function value has the module's `this` wherever it is: null.
 */
export function ownThisOf(ctx: PlanContext, fn: Node): 'this' | 'super' | null {
  if (
    fn.type !== 'FunctionExpression' ||
    !/\b(?:this|super)\b/.test(ctx.analysis.source.code.slice(fn.start, fn.end))
  ) {
    return null
  }
  const roots: Array<Node> = [...fn.params]
  if (fn.body) {
    roots.push(fn.body)
  }
  for (const use of walkMoved(ctx.t1, roots).uses) {
    if (use.kind === 'this' || use.kind === 'super') {
      return use.kind
    }
  }
  return null
}

/**
 * The node Babel's program scope binds `id`'s name to
 * (`programPath.scope.getBinding(name).path.node`), or null: the first
 * module-level declaration of the name in source order that Babel registers
 * as a binding. A function's overload signatures, `declare function`,
 * `enum` and `namespace` are none (an overloaded function is bound to its
 * implementation); types are none.
 */
function babelBinding(ctx: PlanContext, id: Node): Node | null {
  const b = ctx.analysis.file.referenceOf(id)?.binding ?? null
  const sym = b ? ctx.symbols.ofBinding(b) : null
  if (sym === null || !ctx.symbols.isModuleLevel(sym)) {
    return null
  }
  const units = (ctx.t1.declaringUnits.get(sym) ?? [])
    .map((u) => ctx.t1.units[u]!)
    .filter(
      (u) =>
        u.kind !== 'type' &&
        [
          'FunctionDeclaration',
          'ClassDeclaration',
          'VariableDeclarator',
          'ImportSpecifier',
          'ImportDefaultSpecifier',
          'ImportNamespaceSpecifier',
        ].includes(u.node.type),
    )
    .sort((a, b) => a.range.start - b.range.start)
  return units[0]?.node ?? null
}

/**
 * The module bindings a chunk imports from the route file in the Babel splitter; it
 * copies whatever else it reads: the route
 * binding, what `export const|let|var` declares (`compileCodeSplitVirtualRoute`
 * turns those statements into imports), and the shared names
 * (`computeSharedBindings`: the Babel splitter moves them to `?tsr-shared=1`; here they
 * live in the shared module placement creates, which the route module and
 * the chunks import).
 */
function chunkImportsOnMain(
  ctx: PlanContext,
  route: RouteModuleInfo,
  groupings: CodeSplitGroupings,
  decisions: ReadonlyArray<SplitDecision>,
): { imported: Set<SymbolId>; shared: Set<SymbolId> } {
  const shared = sharedNamesOnMain(ctx, route, groupings, decisions)
  const imported = new Set(shared)
  imported.add(route.routeSym)
  for (const unit of ctx.t1.units) {
    const item = ctx.t1.items[unit.item]!.node
    if (
      unit.kind !== 'type' &&
      item.type === 'ExportNamedDeclaration' &&
      item.declaration?.type === 'VariableDeclaration'
    ) {
      for (const s of unit.declares) {
        imported.add(s)
      }
    }
  }
  return { imported, shared }
}

/**
 * The Babel splitter's `computeSharedBindings`: the module-level `const|let|var`,
 * function and class bindings (not imports, not the route binding) that
 * the values of route options under two or more group numbers read,
 * transitively through these declarations (an option in no group is group
 * -1, kept or deleted alike); a destructuring declarator whose names are
 * read under two or more group numbers between them, or one of whose names
 * is shared, has all its names shared; a name whose declaration reads the
 * route binding, transitively, is not. An object-form loader (the Babel splitter fails
 * to compile one) is read as what stays and what splits: its text is group
 * -1 but for its handler's value when that splits, which is the
 * loader's group.
 */
function sharedNamesOnMain(
  ctx: PlanContext,
  route: RouteModuleInfo,
  groupings: CodeSplitGroupings,
  decisions: ReadonlyArray<SplitDecision>,
): Set<SymbolId> {
  const { t1 } = ctx
  const shared = new Set<SymbolId>()
  // `collectLocalBindingsFromStatement`, `localModuleLevelBindings.delete('Route')`
  const declarators = new Map<SymbolId, Array<Unit>>()
  for (const unit of t1.units) {
    if (
      unit.kind !== 'type' &&
      (unit.node.type === 'VariableDeclarator' ||
        unit.node.type === 'FunctionDeclaration' ||
        unit.node.type === 'ClassDeclaration')
    ) {
      for (const s of unit.declares) {
        if (s !== route.routeSym) {
          declarators.set(s, [...(declarators.get(s) ?? []), unit])
        }
      }
    }
  }
  if (declarators.size === 0) {
    return shared
  }
  // plain properties (`t.isObjectProperty`) and methods (read as the
  // function expression they split as, #8623), `codeSplitGroupings` skipped
  const props = route.props.filter(
    (p) =>
      (p.kind === 'init' || p.kind === 'shorthand' || p.kind === 'method') &&
      p.key !== null &&
      p.key !== 'codeSplitGroupings' &&
      p.value !== null,
  )
  const groupOf = (key: string) =>
    groupings.findIndex((group) => (group as Array<string>).includes(key))
  /**
   * Each option's text with its group number (`except`: the text of another
   * part; `method`: a method's, split or staying); `undefined` reads nothing
   * and counts for no group.
   */
  const parts: Array<{
    range: Range
    group: number
    except?: Range
    method?: 'split' | 'stays'
  }> = []
  for (const p of props) {
    const v = p.value!
    if (v.type === 'Identifier' && v.name === 'undefined') {
      continue
    }
    const range = { start: v.start, end: v.end }
    if (!objectLoaderOf(p)) {
      parts.push({
        range,
        group: groupOf(p.key!),
        ...(p.kind === 'method' && {
          method: decisions.some((d) => d.key === p.key) ? 'split' : 'stays',
        }),
      })
      continue
    }
    const handler = decisions.find(
      (d) =>
        d.key === 'loader' &&
        d.region.start >= range.start &&
        d.region.end <= range.end,
    )?.region
    parts.push({ range, group: -1, except: handler })
    if (handler) {
      parts.push({ range: handler, group: groupOf(p.key!) })
    }
  }
  {
    const splitGroups = new Set<number>()
    let nonSplit = false
    for (const { group } of parts) {
      if (group === -1) {
        nonSplit = true
      } else {
        splitGroups.add(group)
      }
    }
    if (!nonSplit && splitGroups.size < 2) {
      return shared
    }
  }
  /**
   * The names the Babel splitter collects in a range (`collectModuleLevelRefsFromNode`,
   * Babel's `t.isReferenced`): an assignment's target (`x = …`, `x += …`,
   * `[x] = …`) is none; an update (`x++`) and a member write's object are.
   * the Babel splitter reads the text Start leaves in the route module: text an earlier
   * planner erased in this environment (a server fn's handler on the
   * client) or moved to another output (in its lazy module) reads
   * nothing here.
   */
  const { file } = ctx.analysis
  const env = ctx.rewrites.view('env')
  const namesIn = (range: Range, except?: Range): Array<SymbolId> =>
    t1.refs
      .refsIn(range)
      .filter(
        (r) =>
          (except === undefined ||
            r.range.start < except.start ||
            r.range.start >= except.end) &&
          (r.kind !== 'write' ||
            file.parentOf(file.nodeAt(r.range.start)!)?.type ===
              'UpdateExpression') &&
          !env.isRelocatedAt(r.range.start) &&
          !env.isErasedAt(r.range.start),
      )
      .map((r) => r.sym)
  /** `buildDependencyGraph`: what each declaration reads (with the route binding: `fullDepGraph`), once per declaration (every closure walks it). */
  const reads = new Map<SymbolId, Array<SymbolId>>()
  const readsOf = (s: SymbolId): Array<SymbolId> => {
    let out = reads.get(s)
    if (out === undefined) {
      out = (declarators.get(s) ?? []).flatMap((u) =>
        namesIn(u.range).filter(
          (r) => r !== s && (declarators.has(r) || r === route.routeSym),
        ),
      )
      reads.set(s, out)
    }
    return out
  }
  const closure = (from: Iterable<SymbolId>): Set<SymbolId> => {
    const seen = new Set<SymbolId>()
    const work = [...from]
    while (work.length > 0) {
      const s = work.pop()!
      if (!seen.has(s)) {
        seen.add(s)
        work.push(...readsOf(s))
      }
    }
    return seen
  }
  const groupsOf = new Map<SymbolId, Set<number>>()
  // a method that stays is route-module code, as in the Babel splitter (which reads no
  // method): it reads a name only when a split method reads it too, so the
  // staying ones come last
  const bySplitMethod = new Set<SymbolId>()
  parts.sort((a, b) => +(a.method === 'stays') - +(b.method === 'stays'))
  for (const { range, group, except, method } of parts) {
    const direct = namesIn(range, except).filter((s) => declarators.has(s))
    for (const s of closure(direct)) {
      if (method === 'split') {
        bySplitMethod.add(s)
      }
      if (declarators.has(s) && (method !== 'stays' || bySplitMethod.has(s))) {
        groupsOf.set(s, (groupsOf.get(s) ?? new Set()).add(group))
      }
    }
  }
  for (const [s, groups] of groupsOf) {
    if (groups.size >= 2) {
      shared.add(s)
    }
  }
  // `expandSharedDestructuredDeclarators`, `expandDestructuredDeclarations`
  for (const unit of t1.units) {
    if (
      unit.node.type !== 'VariableDeclarator' ||
      unit.node.id.type === 'Identifier'
    ) {
      continue
    }
    const groups = new Set(
      unit.declares.flatMap((s) => [...(groupsOf.get(s) ?? [])]),
    )
    if (groups.size >= 2 || unit.declares.some((s) => shared.has(s))) {
      for (const s of unit.declares) {
        shared.add(s)
      }
    }
  }
  // `removeBindingsTransitivelyDependingOn(shared, fullDepGraph, ['Route'])`
  for (const s of [...shared]) {
    if (closure(readsOf(s)).has(route.routeSym)) {
      shared.delete(s)
    }
  }
  return shared
}

/**
 * Whether the core found that the chunk taking this value would assign a
 * binding it imports from another module of the file (a fallback of the
 * previous round at the value, or at the declaration of the binding it
 * names: a shared `let`, an `export let`, where the Babel splitter's build fails): the
 * option stays in the route module, as the values `splitOnMain` refuses do.
 */
function assignsWhatItImports(
  ctx: PlanContext,
  value: Node,
  valueSym: SymbolId | null,
): boolean {
  const inner = claimedValueOf(value)
  if (ctx.fallbackAt({ start: inner.start, end: inner.end }) !== undefined) {
    return true
  }
  const { t1 } = ctx
  return (
    valueSym !== null &&
    (t1.declaringUnits.get(valueSym) ?? []).some(
      (u) => ctx.fallbackAt(t1.units[u]!.range) !== undefined,
    )
  )
}

function containsSyntax(node: Node, type: RegExp): boolean {
  let found = false
  walk(node, {
    enter: (n, wctx) => {
      if (type.test(n.type)) {
        found = true
        wctx.stop()
      }
    },
  })
  return found
}
