/**
 * Start candidates of one module: the value analysis
 * over the module's bindings (imports resolved by `prefetch.ts`) and the
 * candidates enumerated from every Start-valued binding by climbing its
 * references through call and member chains (`parentOf`, never a walk).
 *
 * Every place a climb ends is classified: a position the analysis follows
 * (a chain link, a binding, a join, a function's return, an export the
 * summaries follow), a use as data, or an escape, where a value server code
 * can still be attached to (`takesServerCode`) goes where the compiler
 * cannot follow it. The client fails at an escape that ships.
 *
 * One analysis per plan, shared by `start-env`'s plan, server code and server text.
 */
import {
  ValueAnalysis,
  isExpressionWrapper,
  isKnownSpecifier,
  ownEntry,
  propertyKeyName,
  recognizeImport,
  staticMemberName,
  wrappedParent,
} from '@tanstack/router-utils/compiler'
import { START_KINDS } from './recognizer'
import {
  importResolverOf,
  isPlainRead,
  isStartValue,
  takesServerCode,
} from './prefetch'
import type {
  AbstractValue,
  ModuleAnalysis,
  YukuNode as Node,
  PlanContext,
  RecognizerTable,
} from '@tanstack/router-utils/compiler'

type CallNode = Extract<Node, { type: 'CallExpression' }>
type MemberNode = Extract<Node, { type: 'MemberExpression' }>
type JsxElementNode = Extract<Node, { type: 'JSXElement' }>

interface ChainLink {
  method: string
  call: CallNode
  member: MemberNode
  /** The receiver's value before this link. */
  receiver: AbstractValue
  /** The first argument (null when absent). */
  arg: Node | null
  argIsSpread: boolean
}

export interface Chain {
  /** The node the segment starts at in this module: a factory call or a reference to a stored value. */
  head: Node
  headIsFactoryCall: boolean
  links: Array<ChainLink>
  /** The outermost call/member node of the segment (wrappers excluded). */
  terminal: Node
  terminalValue: AbstractValue
  /** The terminal with its enclosing wrappers (parens, TS assertions, optional chain). */
  wrapped: Node
  /** The parent of `wrapped`. */
  parent: Node | null
  /** The chain ends at a computed member (an unsupported use): left to the runtime, an error where it may leak. */
  unsupported: boolean
}

interface EnvOnlyCall {
  call: CallNode
  kind: 'server' | 'client'
  arg: Node | null
}

interface RscCall {
  call: CallNode
  kind: 'rsc:render' | 'rsc:composite' | 'rsc:stream'
}

/**
 * Why a value server code can still be attached to escapes: `flow` (passed
 * to unknown code, stored in a container, a class field or an assignment,
 * awaited, rendered…), `member` (a detached or unknown member of a builder,
 * a method of a factory), `computed` (a computed member: the chain is left to
 * the runtime), `return` (from a function the domain cannot summarise:
 * control flow, async, a generator, a method), `reassigned` (a written
 * binding), `pattern` (destructured, other than a namespace's or a start
 * instance's factories).
 */
export type EscapeReason =
  | 'flow'
  | 'member'
  | 'computed'
  | 'return'
  | 'reassigned'
  | 'pattern'

export interface Escape {
  node: Node
  reason: EscapeReason
  value: AbstractValue
  /** A `flow` escape inside what an isomorphic implementation or an env-only fn's function returns (for its message). */
  returnedFrom?: 'isoFn' | 'clientOnlyFn' | 'serverOnlyFn'
  /**
   * The outermost `createServerOnlyFn` call whose implementation gives the
   * value (returns it, maybe through other such calls, or is it): the
   * client erases the implementation and keeps the call, so the escape ships
   * where the call does.
   */
  serverOnlyCall?: CallNode
}

export interface StartAnalysis {
  chains: Array<Chain>
  envOnlyCalls: Array<EnvOnlyCall>
  clientOnlyElements: Array<JsxElementNode>
  rscCalls: Array<RscCall>
  escapes: Array<Escape>
}

const cache = new WeakMap<ModuleAnalysis, StartAnalysis>()

/** The `<ClientOnly>` elements start-env erases the children of in the compile of `analysis` (none when it planned nothing). */
export const clientOnlyElementsOf = (
  analysis: ModuleAnalysis,
): ReadonlyArray<JsxElementNode> =>
  cache.get(analysis)?.clientOnlyElements ?? []

function isRscKind(kind: string): kind is RscCall['kind'] {
  return (
    kind === START_KINDS.rscRender ||
    kind === START_KINDS.rscComposite ||
    kind === START_KINDS.rscStream
  )
}

export function isFunctionNode(n: Node): n is Extract<
  Node,
  {
    type:
      | 'ArrowFunctionExpression'
      | 'FunctionExpression'
      | 'FunctionDeclaration'
  }
> {
  return (
    n.type === 'ArrowFunctionExpression' ||
    n.type === 'FunctionExpression' ||
    n.type === 'FunctionDeclaration'
  )
}

/**
 * A server-only argument the analysis recognises: of a link the recognizer
 * table keeps on the server (`builderLinks`: a server fn's `.handler()` and
 * `.validator()`, a middleware's `.server()` and `.validator()`, an
 * isomorphic fn's `.server()`), or of a `createServerOnlyFn` call. The one
 * list of them: start-env's checks, its part of the module's server-only
 * text, and the server-code net's recorder.
 */
/** Where server code is passed: a builder kind and its method, or `createServerOnlyFn` (`serverOnly`). */
export type ServerCodePosition =
  | 'serverFn.handler'
  | 'serverFn.validator'
  | 'middleware.server'
  | 'middleware.validator'
  | 'isoFn.server'
  | 'serverOnly'

export interface ServerCodeArg {
  arg: Node
  /** The builder kind and method (`serverFn.handler`), or `serverOnly`. */
  position: ServerCodePosition
  /** The API as written: `.handler`, `.server`, `createServerOnlyFn`. */
  api: string
  /** start-env compiles the site: its chain is followed whole, or it is an isomorphic fn's (`compilesIsoFn`). */
  compiled: boolean
}

/** Every server-only argument of `analysis`, chains first, in their order. */
export function serverCodeArgs(
  analysis: StartAnalysis,
  table: RecognizerTable,
): Array<ServerCodeArg> {
  const args: Array<ServerCodeArg> = []
  for (const chain of analysis.chains) {
    for (const { receiver, method, arg } of chain.links) {
      const kind = receiver.t === 'builder' ? receiver.kind : receiver.t
      const links = ownEntry(table.builderLinks, kind)
      if (arg !== null && links && ownEntry(links, method) === 'server') {
        args.push({
          arg,
          // (the recognizer table's server links)
          position: `${kind}.${method}` as ServerCodePosition,
          api: `.${method}`,
          compiled: !chain.unsupported || compilesIsoFn(chain),
        })
      }
    }
  }
  for (const { kind, arg } of analysis.envOnlyCalls) {
    if (kind === 'server' && arg !== null) {
      args.push({
        arg,
        position: START_KINDS.serverOnly,
        api: 'createServerOnlyFn',
        compiled: true,
      })
    }
  }
  return args
}

/**
 * Whether start-env replaces an isomorphic fn chain. One its computed
 * member ends after links (`.client(fn)['name']`) is compiled, and the member
 * reads the compiled value, as a dot member does; one ending at a computed
 * member right after its factory call or stored value
 * (`createIsomorphicFn()['server'](…)`) is left to the runtime. The client
 * reports both uses (`start-escape:computed`).
 */
export function compilesIsoFn(chain: Chain): boolean {
  const v = chain.terminalValue
  return (
    (v.t === 'isoFn' || (v.t === 'builder' && v.kind === 'isoFn')) &&
    (!chain.unsupported || chain.links.length > 0)
  )
}

/**
 * The Start analysis of a plan: computed once per compile attempt.
 */
export function startAnalysisOf(
  ctx: Pick<PlanContext, 'analysis' | 'symbols' | 'prefetched'>,
  table: RecognizerTable,
): StartAnalysis {
  const hit = cache.get(ctx.analysis)
  if (hit) {
    return hit
  }
  const prefetch = ctx.prefetched.get('start-env')
  const file = ctx.analysis.file
  const values = new ValueAnalysis(file, {
    table,
    resolveImport: importResolverOf(prefetch),
    // (the map, not the analysis: `cache` is keyed by the analysis, and a
    // value referring to its key keeps both alive until a full GC)
    declarations: ctx.analysis.declarations,
  })
  const result: StartAnalysis = {
    chains: [],
    envOnlyCalls: [],
    clientOnlyElements: [],
    rscCalls: [],
    escapes: [],
  }
  const parentOf = (n: Node) => file.parentOf(n)
  const seenTerminal = new Set<Node>()
  const seenEnvOnly = new Set<Node>()
  const seenJsx = new Set<Node>()
  const seenRsc = new Set<Node>()
  const queued = new Set<number>()
  const queue: Array<number> = []

  const enqueueBinding = (bindingId: number) => {
    if (queued.has(bindingId)) {
      return
    }
    queued.add(bindingId)
    queue.push(bindingId)
  }

  /** Values a segment hands on to a new segment (a join, a function expression returning it). */
  const handoffs: Array<[Node, AbstractValue]> = []
  const handedOff = new Set<Node>()
  const handoff = (n: Node, v: AbstractValue) => {
    if (!handedOff.has(n)) {
      handedOff.add(n)
      handoffs.push([n, v])
    }
  }

  const escaped = new Set<Node>()
  const escape = (
    node: Node,
    value: AbstractValue,
    reason: EscapeReason,
    returnedFrom?: Escape['returnedFrom'],
  ) => {
    if (takesServerCode(table, value) && !escaped.has(node)) {
      escaped.add(node)
      const serverOnlyCall = serverOnlyCallGiving(node)
      result.escapes.push({
        node,
        reason,
        value,
        ...(returnedFrom && { returnedFrom }),
        ...(serverOnlyCall && { serverOnlyCall }),
      })
    }
  }

  /** `Escape.serverOnlyCall` of a value at `node`. */
  const serverOnlyCallGiving = (node: Node): CallNode | undefined => {
    const landing = landingOf(node)
    if (
      landing?.p.type !== 'CallExpression' ||
      landing.p.callee === landing.n
    ) {
      return undefined
    }
    const call = landing.p
    const v = values.valueOf(call.callee)
    return v.t === 'factory' && table.envOnlyKinds[v.kind] === 'server'
      ? (serverOnlyCallGiving(call) ?? call)
      : undefined
  }

  /**
   * A declaration giving its name a Start value (`var a = createServerFn()`,
   * `var { createServerFn: a } = Start`): followed when the name's value is
   * this declaration's, else the name holds something else at its uses
   * (`var a = 1; var a = …`, `function a() {}; var a = …`: the first
   * declaration with a value decides it).
   */
  const declared = (decl: Node, value: AbstractValue, at: Node) => {
    const b = file.bindingOf(decl)
    if (!b) {
      return
    }
    if (values.valuedDeclarationOf(b.id) === decl) {
      enqueueBinding(b.id)
    } else {
      escape(at, value, 'reassigned')
    }
  }

  const enclosingFunction = (n: Node): Node | null => {
    for (const a of file.ancestors(n)) {
      if (isFunctionNode(a)) {
        return a
      }
    }
    return null
  }

  /** A function whose value is a method, a getter or a setter of an object or class. */
  const isMethod = (fn: Node): boolean => {
    const p = parentOf(fn)
    return (
      p !== null &&
      (p.type === 'MethodDefinition' ||
        (p.type === 'Property' &&
          p.value === fn &&
          (p.method || p.kind !== 'init')))
    )
  }

  /** Whether `target` (with its wrappers) is written in `p`, its parent: assigned, updated, deleted, a destructuring target. */
  const isWritten = (p: Node | null, target: Node): boolean => {
    switch (p?.type) {
      case 'AssignmentExpression':
      case 'ForInStatement':
      case 'ForOfStatement':
      case 'AssignmentPattern':
        return p.left === target
      case 'UnaryExpression':
        return p.operator === 'delete'
      case 'UpdateExpression':
      case 'ArrayPattern':
      case 'RestElement':
        return true
      case 'Property':
        return p.value === target && parentOf(p)?.type === 'ObjectPattern'
      default:
        return false
    }
  }

  /**
   * Whether `member`, the `.options` of a server fn or middleware builder,
   * only has options read by name (`b.options.method`, `const { method } =
   * b.options`): nothing attaches server code there. Not the object handed
   * on or written to (a validator is server code), nor its `middleware`
   * list (it holds builders server code can still be attached to).
   */
  const readsOptionsByName = (
    member: MemberNode,
    value: AbstractValue,
  ): boolean => {
    if (
      value.t !== 'builder' ||
      (value.kind !== START_KINDS.serverFn &&
        value.kind !== START_KINDS.middleware)
    ) {
      return false
    }
    const [outer, p] = wrappedParent(file, member)
    if (p?.type === 'MemberExpression' && p.object === outer) {
      const name = staticMemberName(p)
      const [read, q] = wrappedParent(file, p)
      return name !== null && name !== 'middleware' && !isWritten(q, read)
    }
    return (
      p?.type === 'VariableDeclarator' &&
      p.init === outer &&
      p.id.type === 'ObjectPattern' &&
      p.id.properties.every((prop) => {
        const key = propertyKeyName(prop)
        return key !== null && key !== 'middleware'
      })
    )
  }

  /** Whether a call is an isomorphic fn's `.server(fn)` or `.client(fn)`: what `fn` returns is what the fn's call gives. */
  const isIsoFnLink = (call: CallNode): boolean => {
    const v = values.valueOf(call.callee)
    return (
      v.t === 'member' &&
      (v.object.t === 'isoFn' ||
        (v.object.t === 'builder' && table.terminal[v.object.kind] === 'isoFn'))
    )
  }

  /** A call whose arguments Start's runtime consumes as data: a factory's, or a builder's method; not one handing back what its argument returns (an isomorphic fn's link, an env-only fn). */
  const isStartSink = (call: CallNode): boolean => {
    const v = values.valueOf(call.callee)
    return (
      !isIsoFnLink(call) &&
      (v.t === 'factory'
        ? isStartValue(table, v) && !table.envOnlyKinds[v.kind]
        : v.t === 'member' && v.object.t === 'builder')
    )
  }

  /** A TS namespace's export is a property of the namespace, read by no reference. */
  const isNamespaceExport = (declaration: Node | null): boolean => {
    const e = declaration && parentOf(declaration)
    return (
      e?.type === 'ExportNamedDeclaration' &&
      parentOf(e)?.type === 'TSModuleBlock'
    )
  }

  /**
   * Where a value inside array and object literals, a join of them and the
   * function expression returning them lands: `p`, the first other parent,
   * with `n`, its child the climb came from (null: a function declaration's
   * or a top-level return, or the program).
   */
  const landingOf = (from: Node): { p: Node; n: Node } | null => {
    let n: Node = from
    for (let p = parentOf(n); p; p = parentOf(n)) {
      if (
        isExpressionWrapper(p) ||
        p.type === 'ArrayExpression' ||
        p.type === 'ObjectExpression' ||
        p.type === 'SpreadElement' ||
        p.type === 'LogicalExpression' ||
        (p.type === 'ConditionalExpression' && p.test !== n) ||
        (p.type === 'Property' && p.value === n && p.kind === 'init') ||
        (p.type === 'ArrowFunctionExpression' && p.body === n)
      ) {
        n = p
      } else if (p.type === 'ReturnStatement') {
        const fn = enclosingFunction(p)
        if (!fn || fn.type === 'FunctionDeclaration') {
          return null
        }
        n = fn
      } else {
        return { p, n }
      }
    }
    return null
  }

  /**
   * Whether a value inside array and object literals, a join of them (and
   * the function returning them, or a `const` list only such uses read)
   * reaches a Start call's argument: `.middleware([mw])`, `.middleware(common)`,
   * `createStart(() => ({ functionMiddleware: [mw] }))`.
   */
  const reachesStartSink = (from: Node, seen = new Set<Node>()): boolean => {
    const landing = landingOf(from)
    if (!landing) {
      return false
    }
    const { p, n } = landing
    return p.type === 'VariableDeclarator'
      ? constListReachesSink(p, seen)
      : p.type === 'CallExpression' && p.callee !== n && isStartSink(p)
  }

  /** The implementation whose return a value in literals ends in, when it is an isomorphic fn's or an env-only fn's. */
  const returnedFrom = (from: Node): Escape['returnedFrom'] => {
    const landing = landingOf(from)
    // (the implementation itself, `createClientOnlyFn(() => mw)`, is passed, not returned)
    if (
      !landing ||
      landing.p.type !== 'CallExpression' ||
      landing.n === from ||
      !isFunctionNode(landing.n) ||
      landing.p.callee === landing.n
    ) {
      return undefined
    }
    const call = landing.p
    if (isIsoFnLink(call)) {
      return 'isoFn'
    }
    const v = values.valueOf(call.callee)
    const envOnly = v.t === 'factory' ? table.envOnlyKinds[v.kind] : undefined
    return envOnly && (`${envOnly}OnlyFn` as const)
  }

  /** Whether every read of the unexported `const` that `declarator` declares reaches a Start call's argument. */
  const constListReachesSink = (
    declarator: Extract<Node, { type: 'VariableDeclarator' }>,
    seen: Set<Node>,
  ): boolean => {
    const declaration = parentOf(declarator)
    const b =
      declarator.id.type === 'Identifier' ? file.bindingOf(declarator.id) : null
    if (
      !b ||
      declaration?.type !== 'VariableDeclaration' ||
      declaration.kind !== 'const' ||
      parentOf(declaration)?.type === 'ExportNamedDeclaration'
    ) {
      return false
    }
    // (judged at its first visit)
    if (seen.has(declarator)) {
      return true
    }
    seen.add(declarator)
    return b.references.every(
      (r) => r.inTypePosition || reachesStartSink(r.node, seen),
    )
  }

  const jsxCandidate = (opening: Node) => {
    const element = parentOf(opening)
    if (element && element.type === 'JSXElement' && !seenJsx.has(element)) {
      seenJsx.add(element)
      result.clientOnlyElements.push(element)
    }
  }

  /** Where a value is consumed as data (`outer` in `p`): nothing attaches code to it there. */
  const isDataUse = (p: Node, outer: Node, value: AbstractValue): boolean => {
    switch (p.type) {
      case 'CallExpression':
        // a callee is a use (a server fn called); an argument a Start call
        // consumes is data; a function an isomorphic fn calls is followed
        // through the fn's own call
        return (
          p.callee === outer ||
          isStartSink(p) ||
          isPlainRead(file, p, outer) ||
          (value.t === 'function' && isIsoFnLink(p))
        )
      case 'ArrayExpression':
      case 'SpreadElement':
      case 'Property':
        return reachesStartSink(outer)
      default:
        return isPlainRead(file, p, outer)
    }
  }

  /** Whether `value` is the same kind of builder as the binding plain assignment `write` writes. */
  const isSameBuilder = (
    write: Extract<Node, { type: 'AssignmentExpression' }>,
    value: AbstractValue,
  ): boolean => {
    const target = values.valueOf(write.left)
    return (
      write.operator === '=' &&
      target.t === 'builder' &&
      takesServerCode(table, target) &&
      value.t === 'builder' &&
      value.kind === target.kind
    )
  }

  /**
   * Classifies the position a segment's value `outer` ends in, `p` its
   * parent: followed (a binding, a join or a function's return starts a new
   * segment; an export, which summaries follow), a use as data, or an
   * escape.
   */
  const settle = (p: Node, outer: Node, value: AbstractValue) => {
    switch (p.type) {
      case 'MemberExpression': // a member the climb judged
      case 'SequenceExpression': // a discarded operand: its value goes nowhere
      case 'ExportDefaultDeclaration':
      case 'ExportSpecifier': // summaries follow exports
        return
      case 'AssignmentExpression':
        if (
          p.right === outer &&
          parentOf(p)?.type === 'ExpressionStatement' &&
          isSameBuilder(p, value)
        ) {
          return
        }
        break
      case 'ConditionalExpression':
      case 'LogicalExpression': {
        if (p.type === 'ConditionalExpression' && p.test === outer) {
          return
        }
        // a join: each branch keeps its own links (and edits), the joined value starts a new segment
        const joined = values.valueOf(p)
        if (isStartValue(table, joined)) {
          handoff(p, joined)
        } else {
          escape(outer, value, 'flow')
        }
        return
      }
      case 'ReturnStatement':
      case 'ArrowFunctionExpression': {
        const fn = p.type === 'ReturnStatement' ? enclosingFunction(p) : p
        if (fn === null || isMethod(fn)) {
          escape(outer, value, 'return')
          return
        }
        const binding =
          fn.type === 'FunctionDeclaration' && fn.id
            ? file.bindingOf(fn.id)
            : null
        // (a named function's value is its name's: the first declaration with a value decides it)
        const fv = binding
          ? values.valueOfBinding(binding.id)
          : values.valueOf(fn)
        if (
          fv.t !== 'function' ||
          !isStartValue(table, fv.returns) ||
          isNamespaceExport(fn)
        ) {
          // the function's value does not carry what it returns
          escape(outer, value, 'return')
        } else if (binding) {
          enqueueBinding(binding.id)
        } else {
          handoff(fn, fv)
        }
        return
      }
      case 'VariableDeclarator':
        if (p.init !== outer) {
          return
        }
        if (p.id.type === 'Identifier') {
          if (isNamespaceExport(parentOf(p))) {
            escape(outer, value, 'flow')
            return
          }
          if (isStartValue(table, value)) {
            declared(p.id, value, outer)
          }
          return
        }
        if (
          p.id.type === 'ObjectPattern' &&
          (value.t === 'namespace' || value.t === 'startInstance')
        ) {
          // `const { createServerFn } = Start`: each destructured binding at any scope
          for (const prop of p.id.properties) {
            if (prop.type !== 'Property' || prop.value.type !== 'Identifier') {
              // a rest element, a default, a nested pattern
              escape(prop, value, 'pattern')
              continue
            }
            const member = values.valueOfDeclaration(prop.value)
            if (member && isStartValue(table, member)) {
              declared(prop.value, member, prop.value)
            } else if (prop.computed) {
              escape(prop, value, 'pattern')
            }
          }
          return
        }
        escape(p.id, value, 'pattern')
        return
    }
    if (takesServerCode(table, value) && !isDataUse(p, outer, value)) {
      escape(outer, value, 'flow', returnedFrom(outer))
    }
  }

  /** Climbs from a reference node with a known value. */
  const climb = (start: Node, startValue: AbstractValue) => {
    const links: Array<ChainLink> = []
    let unsupported = false
    let node: Node = start
    let value = startValue
    let head: Node = start
    let headIsFactoryCall = false
    let outer: Node = node
    let p: Node | null = null
    for (;;) {
      ;[outer, p] = wrappedParent(file, node)
      if (!p) {
        break
      }
      if (p.type === 'CallExpression' && p.callee === outer) {
        const call = p
        if (value.t === 'factory') {
          const kind = value.kind
          const envOnly = table.envOnlyKinds[kind]
          if (envOnly) {
            if (!seenEnvOnly.has(call)) {
              seenEnvOnly.add(call)
              const arg = call.arguments[0] ?? null
              result.envOnlyCalls.push({ call, kind: envOnly, arg })
            }
            return
          }
          if (isRscKind(kind)) {
            if (!seenRsc.has(call)) {
              seenRsc.add(call)
              result.rscCalls.push({ call, kind })
            }
            return
          }
          if (kind === START_KINDS.clientOnlyJsx) {
            return
          }
          const v2 = values.valueOf(call)
          if (v2.t === 'unknown') {
            escape(call, value, 'flow')
            return
          }
          if (links.length === 0) {
            head = call
            headIsFactoryCall = true
          }
          node = call
          value = v2
          continue
        }
        if (
          value.t === 'builder' ||
          value.t === 'function' ||
          value.t === 'untracked'
        ) {
          const v2 = values.valueOf(call)
          if (v2.t === 'unknown' || !isStartValue(table, v2)) {
            escape(call, value, 'flow')
            return
          }
          node = call
          value = v2
          continue
        }
        // an isomorphic fn gives what its implementation returns: the fn's own
        // chain ends here, and that value starts a new segment
        if (value.t === 'isoFn') {
          const v2 = values.valueOf(call)
          if (isStartValue(table, v2)) {
            handoff(call, v2)
          }
        }
        // calling a server fn, an isomorphic fn or an env-only result (a use as data): the chain ends here
        break
      }
      if (p.type === 'MemberExpression' && p.object === outer) {
        const member = p
        if (member.computed) {
          unsupported = takesServerCode(table, value)
          escape(member, value, 'computed')
          break
        }
        const name = staticMemberName(member)
        if (name === null) {
          escape(member, value, 'member')
          return
        }
        const [mOuter, pp] = wrappedParent(file, member)
        if (pp && pp.type === 'CallExpression' && pp.callee === mOuter) {
          const call = pp
          if (value.t === 'builder' || value.t === 'isoFn') {
            const v2 = values.valueOf(call)
            const arg = call.arguments[0] ?? null
            links.push({
              method: name,
              call,
              member,
              receiver: value,
              arg,
              argIsSpread: arg?.type === 'SpreadElement',
            })
            if (v2.t === 'unknown') {
              // an unrecognised method on a builder (`.url()`?): the chain ends here
              links.pop()
              escape(member, value, 'member')
              break
            }
            node = call
            value = v2
            continue
          }
          if (
            value.t === 'namespace' ||
            value.t === 'startInstance' ||
            value.t === 'factory'
          ) {
            const mv = values.valueOf(member)
            if (isStartValue(table, mv)) {
              node = member
              value = mv
              continue
            }
            if (value.t !== 'factory') {
              // another export of the package, another member of the instance: a plain call
              return
            }
          }
          // a method of a factory or of a finished value (`.call`, `.bind`),
          // any method of an untracked builder
          escape(member, value, 'member')
          break
        }
        // a member read that is not called (a namespace read through a namespace too)
        const mv = values.valueOf(member)
        if (isStartValue(table, mv) || mv.t === 'namespace') {
          node = member
          value = mv
          continue
        }
        if (
          value.t !== 'namespace' &&
          value.t !== 'startInstance' &&
          !(name === 'options' && readsOptionsByName(member, value))
        ) {
          // a detached method (`.handler`), a property of a builder
          escape(member, value, 'member')
        }
        break
      }
      if (
        p.type === 'JSXMemberExpression' &&
        p.object === outer &&
        value.t === 'namespace'
      ) {
        const mv = isKnownSpecifier(table, value.specifier)
          ? recognizeImport(table, value.specifier, p.property.name)
          : importResolverOf(prefetch)(value.specifier, p.property.name)
        if (mv.t === 'namespace') {
          // `<UI.Router.ClientOnly>`: a namespace read through a namespace
          node = p
          value = mv
          continue
        }
        if (mv.t === 'factory' && mv.kind === START_KINDS.clientOnlyJsx) {
          const opening = parentOf(p)
          if (
            opening &&
            opening.type === 'JSXOpeningElement' &&
            opening.name === p
          ) {
            jsxCandidate(opening)
          }
        }
        return
      }
      if (p.type === 'SequenceExpression') {
        if (p.expressions[p.expressions.length - 1] !== outer) {
          // a discarded operand: the chain ends here, created and dropped
          break
        }
        node = p
        continue
      }
      break
    }
    // the segment ends: where its value goes
    if (p) {
      settle(p, outer, value)
    }
    if (links.length === 0 && !headIsFactoryCall) {
      return
    }
    if (seenTerminal.has(node)) {
      return
    }
    seenTerminal.add(node)
    result.chains.push({
      head,
      headIsFactoryCall,
      links,
      terminal: node,
      terminalValue: value,
      wrapped: outer,
      parent: p,
      unsupported,
    })
  }

  /** Whether a namespace of a project module has a member with a Start value (phase A), maybe through a namespace. */
  const namespaceHasStartMember = (
    specifier: string,
    seen = new Set<string>(),
  ): boolean => {
    if (!prefetch || seen.has(specifier)) {
      return false
    }
    seen.add(specifier)
    const prefix = `${specifier}\u0000`
    for (const [k, v] of prefetch.values) {
      if (
        k.startsWith(prefix) &&
        (isStartValue(table, v) ||
          (v.t === 'namespace' && namespaceHasStartMember(v.specifier, seen)))
      ) {
        return true
      }
    }
    return false
  }
  // seeds: imports with Start values, module-level bindings with Start values
  for (const b of file.bindings) {
    if (b.scope !== file.rootScope) {
      continue
    }
    const v = values.valueOfBinding(b.id)
    if (
      !isStartValue(table, v) &&
      !(v.t === 'namespace' && namespaceHasStartMember(v.specifier))
    ) {
      continue
    }
    enqueueBinding(b.id)
  }
  while (queue.length > 0) {
    const id = queue.shift()!
    const b = file.bindings[id]
    if (!b) {
      continue
    }
    const v = values.valueOfBinding(id)
    for (const ref of b.references) {
      if (ref.inTypePosition) {
        continue
      }
      if (ref.isWrite) {
        // the binding's value is its initialiser's only while nothing writes it,
        // or only the same kind of builder does
        const write = parentOf(ref.node)
        if (
          write?.type !== 'AssignmentExpression' ||
          write.left !== ref.node ||
          !isSameBuilder(write, values.valueOf(write.right))
        ) {
          escape(ref.node, v, 'reassigned')
        }
        continue
      }
      const n = ref.node
      if (n.type === 'JSXIdentifier') {
        if (v.t === 'factory' && v.kind === START_KINDS.clientOnlyJsx) {
          const opening = parentOf(n)
          if (
            opening &&
            opening.type === 'JSXOpeningElement' &&
            opening.name === n
          ) {
            jsxCandidate(opening)
          }
        } else if (v.t === 'namespace') {
          climb(n, v)
        }
        continue
      }
      climb(n, v)
    }
    while (handoffs.length > 0) {
      const [n, v] = handoffs.shift()!
      climb(n, v)
    }
  }
  cache.set(ctx.analysis, result)
  return result
}
