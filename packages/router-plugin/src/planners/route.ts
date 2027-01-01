/**
 * Route recognition and option resolution of the router planner: the route
 * call of a file the generator lists (`routeCallOf`, the generator's own
 * answer, with the entry's kind; its id from the entry), the options object
 * (inline, in a module-level constant, through TypeScript wrappers) and
 * every property of it with its kind and source ranges. Computed per call:
 * the planning round and the server-code check each recognize the route.
 */
import {
  propertyKeyName,
  staticMemberName,
  unwrapExpression,
  wrappedParent,
  writePosition,
} from '@tanstack/router-utils/compiler'
import { importOf } from '@tanstack/router-utils/syntax'
import { routeCallOf } from '@tanstack/router-generator'
import { GROUPINGS_SHAPE, groupingsProblem } from '../core/config'
import { ROUTER_PLANNER } from './config'
import type {
  ClassifiedRef,
  Diagnostic,
  PlanContext,
  Range,
  SymbolId,
  Unit,
} from '@tanstack/router-utils/compiler'
import type { Node, ObjectExpression } from '@tanstack/router-utils/syntax'
import type { ForeignRoute } from '@tanstack/router-generator'
import type { CodeSplitGroupings } from '../core/constants'
import type { RouterPlannerConfig } from './config'

type RouteKind = 'file' | 'root' | 'lazy'

type OptionKind =
  | 'init'
  | 'method'
  | 'shorthand'
  | 'accessor'
  | 'spread'
  | 'computed'

export interface RouteOption {
  /** The property name (`component`, `loader`, …); null for spreads and unknown computed keys. */
  key: string | null
  kind: OptionKind
  /** The `Property` / `SpreadElement` node. */
  prop: Node
  /** The value node (the function of a method, the identifier of a shorthand). */
  value: Node | null
  /** The source text of the key as written (`component`, `'component'`). */
  keyText: string
}

type OptionsResolution =
  | { kind: 'object'; node: ObjectExpression }
  | {
      kind: 'opaque'
      reason: 'imported' | 'call' | 'shared' | 'reassigned' | 'other'
    }
  /** `createRootRoute()`: no options to split or remove */
  | { kind: 'none' }

export interface RouteModuleInfo {
  /** The file's kind in the route tree (the registry entry's). */
  kind: RouteKind
  /** The router package of the configuration's framework. */
  routerPackage: string
  /** The local binding exported as `Route`. */
  routeSym: SymbolId
  /** The call receiving the options. */
  optionsCall: Node
  options: OptionsResolution
  /** The unit holding the options object (the route declarator or a module-level constant). */
  optionsUnit: Unit
  props: Array<RouteOption>
  /** `codeSplitGroupings` written in the file (validated by the caller). */
  fileGroupings: CodeSplitGroupings | null
  /** Non-fatal findings of recognition (reported once per file by the host). */
  warnings: Array<Diagnostic>
  /** The id of the route in the current tree (the registry entry's). */
  routeId: string
}

/** The router planner's phase A result: the route registry entry. */
export interface RouteEntryFacts {
  routeId: string
  /** The file's kind in the route tree (`GetRoutesByFileMapResultValue.kind`). */
  kind: RouteKind
  /** `Route` is the router package's constructor call (`GetRoutesByFileMapResultValue.routerConstructor`; absent: not vouched for). */
  routerConstructor?: boolean
}

/** The properties of an object literal (the route options, an object-form loader), each with its kind and source ranges. */
export function describeOptions(
  ctx: PlanContext,
  options: ObjectExpression,
): Array<RouteOption> {
  const code = ctx.analysis.source.code
  const out: Array<RouteOption> = []
  for (const prop of options.properties) {
    if (prop.type === 'SpreadElement') {
      out.push({
        key: null,
        kind: 'spread',
        prop,
        value: prop.argument,
        keyText: '',
      })
      continue
    }
    const key = propertyKeyName(prop)
    const keyText = code.slice(prop.key.start, prop.key.end)
    let kind: OptionKind
    // (an accessor whatever its key: `get ['codeSplitGroupings']()` too)
    if (prop.kind === 'get' || prop.kind === 'set') {
      kind = 'accessor'
    } else if (prop.computed) {
      kind = 'computed'
    } else if (prop.method) {
      kind = 'method'
    } else if (prop.shorthand) {
      kind = 'shorthand'
    } else {
      kind = 'init'
    }
    out.push({ key, kind, prop, value: prop.value, keyText })
  }
  return out
}

/**
 * The one unit declaring a binding's value. A namespace of the same name holding
 * only types declares none: TypeScript erases it, and it stays in the env module.
 */
function onlyValueUnit(ctx: PlanContext, sym: SymbolId): Unit | undefined {
  const values = ctx.t1.declaringUnits
    .get(sym)
    ?.map((id) => ctx.t1.units[id]!)
    .filter((unit) => unit.kind !== 'type')
  return values?.length === 1 ? values[0] : undefined
}

function declaratorOf(ctx: PlanContext, sym: SymbolId): Node | null {
  const { t1, symbols } = ctx
  if (!symbols.isModuleLevel(sym) || symbols.isImport(sym)) {
    return null
  }
  const unit = onlyValueUnit(ctx, sym)
  if (
    !unit ||
    unit.kind !== 'declaration' ||
    unit.node.type !== 'VariableDeclarator' ||
    unit.node.init === null ||
    unit.node.id.type !== 'Identifier'
  ) {
    return null
  }
  if (t1.mutation.isReassigned(sym, liveInEnv(ctx))) {
    return null
  }
  return unit.node.init
}

/**
 * What a value denotes through the module's bindings, wrappers dropped: the
 * initialiser of the `const` it names (`declaratorOf`), followed through
 * each `const` naming another (`const b = a as any`), or the function
 * declaration it names; the value itself (an identifier when it names
 * anything else) otherwise. `syms`: the consts walked, in order (the last
 * one's initialiser is `node`, when it is one).
 */
export function boundValueOf(
  ctx: PlanContext,
  value: Node,
): { node: Node; syms: Array<SymbolId> } {
  let node = unwrapExpression(value)
  const syms: Array<SymbolId> = []
  while (node.type === 'Identifier') {
    const b = ctx.analysis.file.referenceOf(node)?.binding ?? null
    const sym = b ? ctx.symbols.ofBinding(b) : null
    if (sym === null || syms.includes(sym)) {
      break
    }
    const init = declaratorOf(ctx, sym)
    if (init) {
      syms.push(sym)
      node = unwrapExpression(init)
      continue
    }
    const unit = ctx.symbols.isModuleLevel(sym)
      ? onlyValueUnit(ctx, sym)
      : undefined
    if (
      unit?.node.type === 'FunctionDeclaration' &&
      !ctx.t1.mutation.isReassigned(sym, liveInEnv(ctx))
    ) {
      return { node: unit.node, syms }
    }
    break
  }
  return { node, syms }
}

/** Whether each const a value was named through has that one use, unexported (`boundValueOf`'s `syms`). */
export function chainSoleUse(
  ctx: PlanContext,
  syms: ReadonlyArray<SymbolId>,
): boolean {
  return syms.every(
    (sym) =>
      ctx.t1.refs.refsOf(sym).length === 1 && !isExportedSymbol(ctx, sym),
  )
}

/** The mutation model as the env output sees it (a write inside code the environment erases imposes nothing). */
function liveInEnv(ctx: PlanContext): (ref: ClassifiedRef) => boolean {
  return ctx.liveness('env').live
}

/**
 * The `codeSplitGroupings` the route file writes (an array literal, or a
 * local `const` holding one, `boundValueOf`), or what keeps the compiler
 * from reading it.
 */
function readGroupings(
  ctx: PlanContext,
  value: Node,
): CodeSplitGroupings | { problem: string } {
  const shape = `must be ${GROUPINGS_SHAPE}`
  const { node } = boundValueOf(ctx, value)
  if (node.type === 'Identifier') {
    return {
      problem:
        'must be written in the route file, as an array literal or a local `const`: the compiler cannot read an imported or computed value',
    }
  }
  if (node.type !== 'ArrayExpression') {
    return { problem: shape }
  }
  const groups: CodeSplitGroupings = []
  for (const item of node.elements) {
    const group = item ? unwrapExpression(item) : null
    if (!group || group.type !== 'ArrayExpression') {
      return { problem: shape }
    }
    const keys: Array<string> = []
    for (const item of group.elements) {
      const el = item ? unwrapExpression(item) : null
      if (!el || el.type !== 'Literal' || typeof el.value !== 'string') {
        return {
          problem: "must name each option as a string literal (`'component'`)",
        }
      }
      keys.push(el.value)
    }
    groups.push(keys as CodeSplitGroupings[number])
  }
  const problem = groupingsProblem(groups)
  return problem === null ? groups : { problem }
}

/** The router package of a configuration's framework (`@tanstack/react-router`). */
function routerPackageOf(cfg: RouterPlannerConfig): string {
  return `@tanstack/${cfg.framework}-router`
}

/**
 * The route of a module the generator lists (`entry`): the call bound to its
 * `Route` export, as the generator reads it (`routeCallOf`, with the entry's
 * kind). A module whose `Route` is not that call, or one the generator still
 * repairs, is left alone (reported when it imports a route constructor:
 * J2.10).
 */
export function recognizeRoute(
  ctx: PlanContext<typeof ROUTER_PLANNER>,
  entry: RouteEntryFacts,
): RouteModuleInfo | null {
  const { analysis, t1, symbols } = ctx
  const file = analysis.file
  const routerPackage = routerPackageOf(ctx.config)
  const fileName = ctx.displayPath
  const call = routeCallOf(file, { routerPackage, kind: entry.kind })
  if (call.kind !== 'ours') {
    // (a route made by the app's own helper is not recognised: no diagnostic)
    if (call.kind === 'foreign' && call.reason.kind !== 'other') {
      reportUnrecognizedRoute(ctx, entry, call.reason)
    }
    return null
  }
  if (call.repair !== 'none') {
    // the generator rewrites it next (one generation later in dev)
    return null
  }
  const warnings: Array<Diagnostic> = []
  const declared = file.bindingOf(call.declarator.id)
  const routeSym = declared ? symbols.ofBinding(declared) : null
  const routeUnit = routeSym !== null ? onlyValueUnit(ctx, routeSym) : undefined
  if (routeSym === null || routeUnit?.node !== call.declarator) {
    // (a namespace of values merged with `Route`: two units declare it)
    reportUnrecognizedRoute(ctx, entry, { kind: 'wrapped' })
    return null
  }
  const outer = call.call
  // J2.11: a second constructor call in the module
  const calleeObject =
    call.callee.type === 'MemberExpression'
      ? unwrapExpression(call.callee.object as Node)
      : call.callee
  const calleeBinding = file.referenceOf(calleeObject)?.binding ?? null
  const factoryRefs = calleeBinding
    ? t1.refs.refsOf(symbols.ofBinding(calleeBinding))
    : []
  // the direct calls of the factory: of its binding, or of the same member
  // of the router's namespace (`Router.createFileRoute(…)`)
  const member = call.property?.type === 'Identifier' ? call.property : null
  const calls: Array<Range> = []
  for (const r of factoryRefs) {
    if (r.kind !== 'value') {
      continue
    }
    if (!member) {
      if (r.ctx === 'callee') {
        calls.push(r.range)
      }
      continue
    }
    // (through the wrappers around the namespace and the member:
    // `(Router).createFileRoute`, `Router!.createFileRoute`,
    // `(Router.createFileRoute)(…)`)
    const [object, access] = wrappedParent(file, file.nodeAt(r.range.start))
    if (access?.type !== 'MemberExpression') {
      continue
    }
    const [callee, parent] = wrappedParent(file, access)
    if (
      access.object.start === object.start &&
      staticMemberName(access) === member.name &&
      parent?.type === 'CallExpression' &&
      parent.callee.start === callee.start &&
      parent.callee.end === callee.end
    ) {
      calls.push({ start: access.start, end: access.end })
    }
  }
  // one route call per file; another one is an error at that call
  const curried = call.callee !== unwrapExpression(outer.callee as Node)
  for (const range of calls) {
    if (range.start !== call.callee.start) {
      warnings.push({
        severity: 'error',
        message: `[tanstack-router] ${fileName} calls ${call.constructor} more than once, which is not supported. Write one \`${call.constructor}\` call per file, bound to its \`Route\` export (\`export const Route = ${call.constructor}(${curried ? `'/path')(` : ''}{ … })\`), with everything this call holds on that route, and remove this call.`,
        range,
        by: ROUTER_PLANNER,
        code: 'route-several-calls',
      })
    }
  }
  const argument = outer.arguments[0]
  let options: OptionsResolution
  let optionsUnit: Unit = routeUnit
  if (!argument) {
    options = { kind: 'none' }
  } else {
    // the object literal, or the one a chain of consts names when no
    // other code names the object or a const of the chain: a reference
    // count, no alias analysis (`const z = a; z.server = …` writes it)
    const { node, syms } = boundValueOf(ctx, argument)
    const last = syms.at(-1)
    if (node.type === 'ObjectExpression') {
      if (last === undefined) {
        options = { kind: 'object', node }
      } else if (!chainSoleUse(ctx, syms)) {
        options = { kind: 'opaque', reason: 'shared' }
      } else {
        options = { kind: 'object', node }
        optionsUnit = onlyValueUnit(ctx, last)!
      }
    } else if (node.type === 'Identifier') {
      const b = file.referenceOf(node)?.binding ?? null
      const sym = b ? symbols.ofBinding(b) : null
      options = {
        kind: 'opaque',
        reason:
          sym === null
            ? 'other'
            : symbols.isImport(sym)
              ? 'imported'
              : symbols.isModuleLevel(sym) &&
                  t1.mutation.isReassigned(sym, liveInEnv(ctx))
                ? 'reassigned'
                : 'other',
      }
    } else if (node.type === 'CallExpression') {
      options = { kind: 'opaque', reason: 'call' }
    } else {
      options = { kind: 'opaque', reason: 'other' }
    }
  }
  const props =
    options.kind === 'object' ? describeOptions(ctx, options.node) : []
  let fileGroupings: CodeSplitGroupings | null = null
  // read only where this environment splits the route (with splitting off
  // nothing honours them, J2.8; a root route or a `.lazy` file is never
  // split, so its groupings are not read); an accessor isn't read: the
  // default groupings apply
  const groupingsProp =
    ctx.config.split && entry.kind === 'file'
      ? props.find(
          (p) =>
            p.key === 'codeSplitGroupings' &&
            p.value !== null &&
            p.kind !== 'accessor',
        )
      : undefined
  if (groupingsProp?.value) {
    const read = readGroupings(ctx, groupingsProp.value)
    if ('problem' in read) {
      // the module fails, positioned at the value (J2.8: what the user wrote
      // cannot be honoured, so nothing is guessed)
      warnings.push({
        severity: 'error',
        message: `[tanstack-router] The \`codeSplitGroupings\` of ${fileName} ${read.problem}.`,
        range: {
          start: groupingsProp.value.start,
          end: groupingsProp.value.end,
        },
        by: ROUTER_PLANNER,
        code: 'groupings-invalid',
      })
    } else {
      fileGroupings = read
    }
  }
  return {
    kind: entry.kind,
    routerPackage,
    routeSym,
    optionsCall: outer,
    options,
    optionsUnit,
    props,
    fileGroupings,
    warnings,
    routeId: entry.routeId,
  }
}

/**
 * J2.10: the route of a listed file misuses the router's route constructor
 * (`ForeignRoute`), so it is not the one call the compiler reads: it is not
 * split or hot-updated, and under `deleteNodes` its server options stay.
 * One text per cause, with the call of the file's kind to write. A `Route`
 * the file assigns again is refused under `deleteNodes`, at the write: which
 * options it ends up with is not read.
 */
function reportUnrecognizedRoute(
  ctx: PlanContext<typeof ROUTER_PLANNER>,
  entry: RouteEntryFacts,
  reason: Exclude<ForeignRoute, { kind: 'other' }>,
): void {
  const { analysis } = ctx
  const routeExport = analysis.exports.find(
    (e) => e.kind === 'local' && e.name === 'Route' && !e.typeOnly,
  )
  const routeUnit =
    routeExport?.kind === 'local' && routeExport.local !== null
      ? onlyValueUnit(ctx, routeExport.local)
      : undefined
  const declarator =
    routeUnit?.kind === 'declaration' &&
    routeUnit.node.type === 'VariableDeclarator'
      ? routeUnit.node
      : null
  const routerPackage = routerPackageOf(ctx.config)
  const routeCall =
    entry.kind === 'root'
      ? 'createRootRoute({ … })'
      : `${entry.kind === 'lazy' ? 'createLazyFileRoute' : 'createFileRoute'}('${entry.routeId}')({ … })`
  const writeIt = `Write it as \`export const Route = ${routeCall}\``
  let cause: string
  let fix: string
  switch (reason.kind) {
    case 'no-options':
      cause = `calls \`${reason.constructor}\` without passing the route options to the function it returns`
      fix = `${writeIt}.`
      break
    case 'type-only':
      cause = `imports \`${reason.constructor}\` as a type only`
      fix = `Import it as a value: \`import { ${reason.constructor} } from '${routerPackage}'\`.`
      break
    case 'root-call':
      cause =
        reason.constructor === 'createRootRoute'
          ? 'calls `createRootRoute` the wrong way (it takes the route options as its one argument)'
          : 'calls `createRootRouteWithContext` with the route options, but it takes the context type first'
      fix =
        entry.kind !== 'root'
          ? `${writeIt}.`
          : reason.constructor === 'createRootRoute'
            ? 'Pass the route options to it: `createRootRoute({ … })`.'
            : 'Call it with the context type, then with the route options: `createRootRouteWithContext<Ctx>()({ … })`.'
      break
    case 'code-based':
      cause =
        'is created by `createRoute`, the constructor of code-based routes'
      fix = `${writeIt}, without \`getParentRoute\`, \`path\` and \`id\`: the route tree sets them.`
      break
    case 'wrapped':
      cause =
        'is not created by a route constructor call bound to its `Route` export (the call is wrapped, made in a function, stored in another const or in what `Route` is destructured from, or `Route` is declared more than once)'
      fix = `${writeIt}${entry.kind === 'root' ? ' (or `createRootRouteWithContext<Ctx>()({ … })`)' : ''}.`
      break
    case 'reassigned':
      cause = `is assigned to \`Route\` outside its declaration (at ${writePosition(ctx, reason.write)})`
      fix = `${writeIt}, and do not assign \`Route\` elsewhere.`
      break
  }
  // what the compiler would do to the route and does not: what applies to
  // this file in this environment (a root or lazy file is not split, a
  // build has no hot updates)
  const { deleteNodes, split, hmr } = ctx.config
  const lost = [
    split && entry.kind === 'file' && 'code-split',
    hmr && 'hot-updated',
  ].filter(Boolean)
  const deleted = deleteNodes.map((k) => `\`${k}\``).join(', ')
  if (reason.kind === 'reassigned' && deleteNodes.length > 0) {
    // (refused: an error, so every environment erasing them reports it)
    reportRouterDiagnostic(ctx, {
      severity: 'error',
      message: `[tanstack-router] The route of ${ctx.displayPath} ${cause}, so the compiler cannot remove ${deleted} from the options it ends up with: any server code in them would ship to the client. ${fix}`,
      range: { start: reason.write.start, end: reason.write.end },
      by: ROUTER_PLANNER,
      code: 'route-reassigned',
    })
    return
  }
  const consequences = [
    lost.length > 0 && `it is not ${lost.join(' or ')}`,
    deleteNodes.length === 1 &&
      `${deleted} in its options is not removed (any server code in it ships to the client)`,
    deleteNodes.length > 1 &&
      `${deleted} in its options are not removed (any server code in them ships to the client)`,
  ].filter(Boolean)
  if (
    consequences.length === 0 &&
    (reason.kind === 'wrapped' || reason.kind === 'reassigned')
  ) {
    // (such a route works as written: nothing is lost here)
    return
  }
  const range = reason.kind === 'reassigned' ? reason.write : declarator
  reportRouterDiagnostic(ctx, {
    severity: 'warning',
    message: `[tanstack-router] The route of ${ctx.displayPath} ${cause}${consequences.length > 0 ? `, so ${consequences.join(', and ')}` : ''}. ${fix}`,
    range: range ? { start: range.start, end: range.end } : routeExport?.range,
    by: ROUTER_PLANNER,
    code: 'route-unrecognized',
  })
}

/**
 * Reports a router planner diagnostic from its owner environment: every
 * error, and every warning but in Start's server environments
 * (`clientReports`): the client's compile of the file reads the same route
 * options and reports them, once, with what ships to the client.
 */
export function reportRouterDiagnostic(
  ctx: PlanContext<typeof ROUTER_PLANNER>,
  d: Diagnostic,
): void {
  if (d.severity === 'warning' && ctx.config.clientReports) {
    return
  }
  ctx.diagnostic(d)
}

/**
 * A module exporting a `Route` while the routes have never been generated
 * (each run of the generator failed): it fails with the generator's error,
 * as the route tree does, instead of being served as written (`server`
 * code included) or compiled as a route it may not be.
 */
export function reportNotGenerated(
  ctx: PlanContext<typeof ROUTER_PLANNER>,
  failure: unknown,
): void {
  const why = (
    failure instanceof Error ? failure.message : String(failure)
  ).replace(/^\[tanstack-router\] /, '')
  ctx.diagnostic({
    severity: 'error',
    message: `[tanstack-router] ${ctx.displayPath} exports a \`Route\`, but the route tree could not be generated, so it is not compiled until it is: ${why}`,
    by: ROUTER_PLANNER,
    code: 'routes-not-generated',
  })
}

/** The router's id of a registry entry (`/__root` is `__root__` on the router). */
export function routerRouteId(routeId: string): string {
  return routeId === '/__root' ? '__root__' : routeId
}

/** The registry digest of a file's entry: its route id, its kind and whether the router's constructor made its Route. */
export function routeEntryDigest(entry: RouteEntryFacts | null): string | null {
  return entry
    ? `${entry.routeId}\u0000${entry.kind}\u0000${entry.routerConstructor ? 'router' : 'foreign'}`
    : null
}

/** Whether `value` means "fall back to the parent" (`undefined`, `null`, a boolean as written): kept as written. Callers unwrap what they look through first. */
export function isFallbackLiteral(value: Node): boolean {
  if (value.type === 'Identifier') {
    return value.name === 'undefined'
  }
  return (
    value.type === 'Literal' &&
    (value.value === null || typeof value.value === 'boolean')
  )
}

/** Whether `value` is already a lazy wrapper of the router (`lazyRouteComponent(...)`, `lazyFn(...)`), left alone. */
export function isAlreadyLazy(
  ctx: PlanContext,
  routerPackage: string,
  value: Node,
): boolean {
  const v = unwrapExpression(value)
  if (v.type !== 'CallExpression') {
    return false
  }
  const callee = unwrapExpression(v.callee as Node)
  if (callee.type !== 'Identifier') {
    return false
  }
  const { file } = ctx.analysis
  const b = file.bindingOf(callee)
  const imp = b && importOf(file, b)
  return (
    imp !== null &&
    (imp.name === 'lazyRouteComponent' || imp.name === 'lazyFn') &&
    imp.specifier === routerPackage
  )
}

/**
 * Whether React Refresh registers a `const` the compiler declares with
 * `init` as a component family, as its transform decides
 * (`findInnerComponents` of react-refresh/babel; oxc and SWC follow it, on
 * code without casts or parentheses, around a call's argument too): a
 * function (not one returning a function), or a call of a higher-order
 * component (`memo(() => …)`, `withAuth(Page)`, `memo(Page as any)`) whose
 * own callee is no `require…`/`import…` name (react-refresh checks the
 * declarator's call only). Route HMR hoists an inline component option into
 * such a `const` when it registers (a family keeps its state across edits); a
 * conditional, a member or another call is no family and stays inline (an
 * edit remounts it).
 */
export function refreshRegisters(init: Node): boolean {
  const v = unwrapExpression(init)
  if (v.type === 'CallExpression' && v.callee.type === 'Identifier') {
    const name = v.callee.name
    if (name.startsWith('require') || name.startsWith('import')) {
      return false
    }
  }
  return refreshFamily(v)
}

/** `findInnerComponents` below the declarator. */
function refreshFamily(node: Node): boolean {
  const v = unwrapExpression(node)
  switch (v.type) {
    case 'ArrowFunctionExpression':
      return v.body.type !== 'ArrowFunctionExpression'
    case 'FunctionExpression':
      return true
    case 'CallExpression': {
      const [arg] = v.arguments
      if (
        arg === undefined ||
        (v.callee.type !== 'MemberExpression' && v.callee.type !== 'Identifier')
      ) {
        return false
      }
      const first = unwrapExpression(arg)
      return first.type === 'Identifier'
        ? /^[A-Z]/.test(first.name)
        : refreshFamily(first)
    }
    default:
      return false
  }
}

/** The module-level symbol an identifier value denotes, or null. */
export function identifierSymbol(
  ctx: PlanContext,
  value: Node,
): SymbolId | null {
  const v = unwrapExpression(value)
  if (v.type !== 'Identifier') {
    return null
  }
  const b = ctx.analysis.file.referenceOf(v)?.binding ?? null
  if (!b) {
    return null
  }
  const sym = ctx.symbols.ofBinding(b)
  if (ctx.symbols.kind(sym) === 'ambient' || !ctx.symbols.isModuleLevel(sym)) {
    return null
  }
  return sym
}

/** Whether a module-level symbol is exported (directly, by a list, as default). */
function isExportedSymbol(ctx: PlanContext, sym: SymbolId): boolean {
  return ctx.analysis.exports.some(
    (e) => e.kind === 'local' && e.local === sym && !e.typeOnly,
  )
}

export function pascal(key: string): string {
  return key.charAt(0).toUpperCase() + key.slice(1)
}
