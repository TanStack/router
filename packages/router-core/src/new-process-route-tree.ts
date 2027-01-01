import { invariant } from './invariant'
import { trimPathRight } from './path'
import { createSieveCache } from './sieve-cache'
import { createNull, last } from './utils'
import type { SieveCache } from './sieve-cache'
import type { InterpolationSegment, RouteInterpolation } from './path'

export const SEGMENT_TYPE_PATHNAME = 0
export const SEGMENT_TYPE_PARAM = 1
export const SEGMENT_TYPE_WILDCARD = 2
export const SEGMENT_TYPE_OPTIONAL_PARAM = 3
const SEGMENT_TYPE_INDEX = 4
const SEGMENT_TYPE_PATHLESS = 5 // only used in matching to represent pathless routes that need to carry more information

/**
 * All the kinds of segments that can be present in a route path.
 */
export type SegmentKind =
  | typeof SEGMENT_TYPE_PATHNAME
  | typeof SEGMENT_TYPE_PARAM
  | typeof SEGMENT_TYPE_WILDCARD
  | typeof SEGMENT_TYPE_OPTIONAL_PARAM

/**
 * All the kinds of segments that can be present in the segment tree.
 */
type ExtendedSegmentKind =
  | SegmentKind
  | typeof SEGMENT_TYPE_INDEX
  | typeof SEGMENT_TYPE_PATHLESS

export type DynamicPathSegment = [
  kind: Exclude<SegmentKind, typeof SEGMENT_TYPE_PATHNAME>,
  key: string,
  prefix: string,
  /** Undefined marks a bare splat, which discards the remaining template. */
  suffix: string | undefined,
]

export function getParamNames(data: RouteInterpolation): Array<string> {
  const cached = data.names
  if (cached) {
    return cached
  }
  const keys: Array<string> = []
  for (const segment of data) {
    if (typeof segment !== 'string') {
      keys.push(segment[1 /* key */])
    }
  }
  return (data.names = keys)
}

/** Parse one segment for matching and retain the same record for interpolation. */
export function parseSegment(
  /** The full path string containing the segment. */
  path: string,
  /** The starting index of the segment within the path. */
  start: number,
  /** The next slash, or the length of the path. */
  end: number,
): InterpolationSegment {
  const part = path.slice(start, end)
  if (part[0] === '$') {
    return part.length === 1
      ? [SEGMENT_TYPE_WILDCARD, '_splat', '', undefined]
      : [SEGMENT_TYPE_PARAM, part.slice(1), '', '']
  }
  const open = part.indexOf('{')
  if (open >= 0) {
    const close = part.indexOf('}', open)
    const optional = part[open + 1] === '-'
    const nameStart = open + (optional ? 3 : 2)
    if (
      close >= 0 &&
      part[nameStart - 1] === '$' &&
      (!optional || nameStart < close)
    ) {
      const key = part.slice(nameStart, close)
      return [
        optional
          ? SEGMENT_TYPE_OPTIONAL_PARAM
          : key
            ? SEGMENT_TYPE_PARAM
            : SEGMENT_TYPE_WILDCARD,
        key || '_splat',
        part.slice(0, open),
        path.slice(start + close + 1, key ? end : path.length),
      ]
    }
  }
  return part
}

type ParsedRoute<T extends RouteLike> = [
  node: AnySegmentNode<T>,
  cursor: number,
  segments: RouteInterpolation | undefined,
]

/** Compile a template, optionally attaching its new segments to the matching trie. */
export function parseSegments<TRouteLike extends RouteLike>(
  defaultCaseSensitive: boolean,
  route: TRouteLike,
  start: number,
): RouteInterpolation
export function parseSegments<TRouteLike extends RouteLike>(
  defaultCaseSensitive: boolean,
  route: TRouteLike,
  start: number,
  node: AnySegmentNode<TRouteLike>,
  dynamicListsToSort?: Array<Array<DynamicSegmentNode<TRouteLike>>>,
  parentInterpolation?: RouteInterpolation,
): ParsedRoute<TRouteLike>
export function parseSegments<TRouteLike extends RouteLike>(
  defaultCaseSensitive: boolean,
  route: TRouteLike,
  start: number,
  node?: AnySegmentNode<TRouteLike>,
  /** Each dynamic sibling list is recorded once, when it first needs sorting. */
  dynamicListsToSort?: Array<Array<DynamicSegmentNode<TRouteLike>>>,
  parentInterpolation?: RouteInterpolation,
): RouteInterpolation | ParsedRoute<TRouteLike> {
  let cursor = start
  const path = route.fullPath ?? route.from
  const options = route.options
  const length = path.length
  const literalEnd = path.endsWith('/') ? length - 1 : length
  const caseSensitive = options?.caseSensitive ?? defaultCaseSensitive
  const parseParams = options?.params?.parse ?? options?.parseParams
  const interpolation =
    !node || path.includes('$')
      ? (parentInterpolation?.slice() ?? [])
      : undefined
  let literalStart = parentInterpolation ? start - 1 : 0
  const tail = parentInterpolation && last(parentInterpolation)
  if (
    interpolation &&
    tail &&
    typeof tail !== 'string' &&
    tail[0] === SEGMENT_TYPE_WILDCARD
  ) {
    // A parent's wildcard consumes the child's template too, but the child
    // still has its own matching nodes. Never change the parent's tuple.
    const own: DynamicPathSegment = [...tail]
    if (own[3] !== undefined) {
      own[3] += path.substring(
        start - (path[start - 2] === '/' ? 2 : 1),
        literalEnd,
      )
    }
    interpolation[interpolation.length - 1] = own
    literalStart = length
  }
  while (cursor < length) {
    const start = cursor
    const next = path.indexOf('/', start)
    let end = next === -1 ? length : next
    const segment = parseSegment(path, start, end)
    cursor = end + 1
    if (typeof segment === 'string') {
      if (node) {
        const children: Map<
          string,
          StaticSegmentNode<TRouteLike>
        > = caseSensitive
          ? (node.static ??= new Map())
          : (node.staticInsensitive ??= new Map())
        const key = caseSensitive ? segment : segment.toLowerCase()
        let child = children.get(key)
        if (!child) {
          child = createSegmentNode(node)
          children.set(key, child)
        }
        node = child
      }
      continue
    }
    const [kind, , prefix, suffix = ''] = segment
    if (kind === SEGMENT_TYPE_WILDCARD) {
      end = length
      cursor = end + 1
    }
    if (interpolation && literalStart < end) {
      if (literalStart < start - 1) {
        interpolation.push(path.slice(literalStart, start - 1))
      }
      segment[2] = '/' + prefix
      if (
        kind === SEGMENT_TYPE_WILDCARD &&
        segment[3] !== undefined &&
        literalEnd < length
      ) {
        segment[3] = suffix.slice(0, -1)
      }
      interpolation.push(segment)
      literalStart = end
    }
    if (node) {
      const sensitive = caseSensitive && !!(prefix || suffix)
      const before = sensitive ? prefix : prefix.toLowerCase()
      const after = sensitive ? suffix : suffix.toLowerCase()
      const siblings: Array<DynamicSegmentNode<TRouteLike>> =
        kind === SEGMENT_TYPE_PARAM
          ? (node.dynamic ??= [])
          : kind === SEGMENT_TYPE_OPTIONAL_PARAM
            ? (node.optional ??= [])
            : (node.wildcard ??= [])
      // Parsed branches and wildcard aliases compete separately.
      let child: DynamicSegmentNode<TRouteLike> | undefined
      if (!parseParams && kind !== SEGMENT_TYPE_WILDCARD) {
        for (const sibling of siblings) {
          if (
            !sibling.parse &&
            sibling.caseSensitive === sensitive &&
            sibling.prefix === before &&
            sibling.suffix === after
          ) {
            child = sibling
            break
          }
        }
      }
      if (!child) {
        child = createSegmentNode(node, kind, sensitive, before, after)
        siblings.push(child)
        if (siblings.length === 2) {
          dynamicListsToSort?.push(siblings)
        }
      }
      node = child
    }
  }

  if (interpolation && literalStart < literalEnd) {
    interpolation.push(path.slice(literalStart, literalEnd))
  }
  // Discard push()'s spare capacity before retaining this array on both owners.
  const segmentData = interpolation?.slice()
  if (!node) {
    return segmentData!
  }

  if (
    parseParams &&
    route.children &&
    !route.isRoot &&
    route.id &&
    route.id[route.id.lastIndexOf('/') + 1] === '_'
  ) {
    const pathlessNode = createSegmentNode(node, SEGMENT_TYPE_PATHLESS)
    ;(node.pathless ??= []).push(pathlessNode)
    node = pathlessNode
  }

  const isLeaf = (route.path || !route.children) && !route.isRoot
  if (isLeaf && literalEnd < length) {
    node = node.index = createSegmentNode(node, SEGMENT_TYPE_INDEX)
  }

  node.parse = parseParams ?? null
  node.priority = options?.params?.priority ?? 0
  // A shared candidate keeps the original names of its first terminal route.
  if (!node.route) {
    node.data = segmentData
    if (isLeaf) {
      node.route = route
    }
  }
  return [node, cursor, segmentData]
}

function sortDynamic<T extends RouteLike>(
  a: DynamicSegmentNode<T>,
  b: DynamicSegmentNode<T>,
) {
  if (!!a.parse !== !!b.parse) {
    return a.parse ? -1 : 1
  }
  if (a.parse && (a.priority || b.priority)) {
    return b.priority - a.priority
  }
  const { prefix: aPrefix, suffix: aSuffix } = a
  const { prefix: bPrefix, suffix: bSuffix } = b
  // Compare nested affixes before presence. Unrelated spellings stay tied.
  return (
    (aPrefix &&
      bPrefix &&
      Number(bPrefix.startsWith(aPrefix)) -
        Number(aPrefix.startsWith(bPrefix))) ||
    (aSuffix &&
      bSuffix &&
      Number(bSuffix.endsWith(aSuffix)) - Number(aSuffix.endsWith(bSuffix))) ||
    Number(!!bPrefix) - Number(!!aPrefix) ||
    Number(!!bSuffix) - Number(!!aSuffix) ||
    Number(b.caseSensitive) - Number(a.caseSensitive)
  )
}

function createSegmentNode<T extends RouteLike>(
  parent?: AnySegmentNode<T>,
  kind?: StaticSegmentNode<T>['kind'],
): StaticSegmentNode<T>
function createSegmentNode<T extends RouteLike>(
  parent: AnySegmentNode<T>,
  kind:
    | typeof SEGMENT_TYPE_PARAM
    | typeof SEGMENT_TYPE_WILDCARD
    | typeof SEGMENT_TYPE_OPTIONAL_PARAM,
  caseSensitive: boolean,
  prefix: string,
  suffix: string,
): DynamicSegmentNode<T>
function createSegmentNode<T extends RouteLike>(
  parent?: AnySegmentNode<T>,
  kind: ExtendedSegmentKind = SEGMENT_TYPE_PATHNAME,
  caseSensitive?: boolean,
  prefix?: string,
  suffix?: string,
): SegmentNode<T> {
  return {
    kind,
    depth: parent ? parent.depth + 1 : 0,
    pathless: null,
    index: null,
    static: null,
    staticInsensitive: null,
    dynamic: null,
    optional: null,
    wildcard: null,
    route: null,
    data: undefined,
    parent,
    parse: null,
    priority: 0,
    caseSensitive,
    prefix,
    suffix,
  }
}

type StaticSegmentNode<T extends RouteLike> = SegmentNode<T> & {
  kind:
    | typeof SEGMENT_TYPE_PATHNAME
    | typeof SEGMENT_TYPE_PATHLESS
    | typeof SEGMENT_TYPE_INDEX
}

type DynamicSegmentNode<T extends RouteLike> = SegmentNode<T> & {
  kind:
    | typeof SEGMENT_TYPE_PARAM
    | typeof SEGMENT_TYPE_WILDCARD
    | typeof SEGMENT_TYPE_OPTIONAL_PARAM
  prefix: string
  suffix: string
  caseSensitive: boolean
}

type AnySegmentNode<T extends RouteLike> =
  | StaticSegmentNode<T>
  | DynamicSegmentNode<T>

type SegmentNode<T extends RouteLike> = {
  kind: ExtendedSegmentKind
  prefix?: string
  suffix?: string
  caseSensitive?: boolean

  pathless: Array<StaticSegmentNode<T>> | null

  /** Exact index segment (highest priority) */
  index: StaticSegmentNode<T> | null

  /** Static segments (2nd priority) */
  static: Map<string, StaticSegmentNode<T>> | null

  /** Case insensitive static segments (3rd highest priority) */
  staticInsensitive: Map<string, StaticSegmentNode<T>> | null

  /** Dynamic segments ($param) */
  dynamic: Array<DynamicSegmentNode<T>> | null

  /** Optional dynamic segments ({-$param}) */
  optional: Array<DynamicSegmentNode<T>> | null

  /** Wildcard segments ($ - lowest priority) */
  wildcard: Array<DynamicSegmentNode<T>> | null

  /** Terminal route (if this path can end here) */
  route: T | null

  /** Original template data for this candidate or parse gate. */
  data: RouteInterpolation | undefined

  parent: AnySegmentNode<T> | undefined

  depth: number

  /** route.options.params.parse function, set on the last node of the route */
  parse: null | ((params: Record<string, string>) => unknown)

  /** route.options.params.priority ?? 0 */
  priority: number
}

type RouteLike = {
  _interpolation?: RouteInterpolation
  id?: string
  path?: string // relative path from the parent,
  children?: Array<RouteLike> // child routes,
  parentRoute?: RouteLike // parent route,
  isRoot?: boolean
  options?: {
    caseSensitive?: boolean
    parseParams?: (params: Record<string, string>) => unknown
    params?: {
      parse?: (params: Record<string, string>) => unknown
      priority?: number
    }
  }
} &
  // router tree
  (| { fullPath: string; from?: never } // full path from the root
    // flat route masks list
    | { fullPath?: never; from: string } // full path from the root
  )

export type ProcessedTree<
  TTree extends Extract<RouteLike, { fullPath: string }>,
  TFlat extends Extract<RouteLike, { from: string }>,
  TSingle extends Extract<RouteLike, { from: string }>,
> = {
  /** a representation of the `routeTree` as a segment tree */
  segmentTree: AnySegmentNode<TTree>
  /** a mini route tree generated from the flat `routeMasks` list */
  masksTree: AnySegmentNode<TFlat> | null
  /** @deprecated keep until v2 so that `router.matchRoute` can keep not caring about the actual route tree */
  singleCache: SieveCache<string, AnySegmentNode<TSingle>>
  /** a cache of route matches from the `segmentTree` */
  matchCache: SieveCache<string, RouteMatch<TTree> | null>
  /** a cache of route matches from the `masksTree` */
  flatCache: SieveCache<string, ReturnType<typeof findMatch<TFlat>>> | null
}

function compileTree<T extends RouteLike>(
  routes: Array<T>,
  caseSensitive: boolean,
  register?: (route: T) => void,
) {
  const root = createSegmentNode<T>()
  const lists: Array<Array<DynamicSegmentNode<T>>> = []
  function visit(
    route: T,
    start: number,
    parentNode: AnySegmentNode<T>,
    parentInterpolation?: RouteInterpolation,
  ) {
    register?.(route)
    const [node, cursor, segments] = parseSegments(
      caseSensitive,
      route,
      start,
      parentNode,
      lists,
      parentInterpolation,
    )
    if (register) {
      route._interpolation = segments
    }
    if (route.children) {
      for (const child of route.children) {
        visit(child as T, cursor, node, segments)
      }
    }
  }
  for (const route of routes) {
    visit(route, 1, root)
  }
  for (const nodes of lists) {
    nodes.sort(sortDynamic)
  }
  return root
}

export function processRouteMasks<
  TRouteLike extends Extract<RouteLike, { from: string }>,
>(
  routeList: Array<TRouteLike>,
  processedTree: ProcessedTree<any, TRouteLike, any>,
) {
  processedTree.masksTree = compileTree(routeList, false)
  processedTree.flatCache = createSieveCache<
    string,
    ReturnType<typeof findMatch<TRouteLike>>
  >(1000)
}

/**
 * Take an arbitrary list of routes, create a tree from them (if it hasn't been created already), and match a path against it.
 */
export function findFlatMatch<T extends Extract<RouteLike, { from: string }>>(
  /** The path to match. */
  path: string,
  /** The `processedTree` returned by the initial `processRouteTree` call. */
  processedTree: ProcessedTree<any, T, any>,
) {
  path ||= '/'
  const cache = processedTree.flatCache!
  const cached = cache.get(path)
  if (cached !== undefined) {
    return cached
  }
  const result = findMatch(path, processedTree.masksTree!)
  cache.set(path, result)
  return result
}

/**
 * @deprecated keep until v2 so that `router.matchRoute` can keep not caring about the actual route tree
 */
export function findSingleMatch(
  from: string,
  caseSensitive: boolean,
  fuzzy: boolean,
  path: string,
  processedTree: ProcessedTree<any, any, { from: string }>,
) {
  from ||= '/'
  path ||= '/'
  const key = caseSensitive ? `case\0${from}` : from
  const cache = processedTree.singleCache
  let tree = cache.get(key)
  if (!tree) {
    tree = compileTree([{ from }], caseSensitive)
    cache.set(key, tree)
  }
  return findMatch(path, tree, fuzzy)
}

type RouteMatch<T extends Extract<RouteLike, { fullPath: string }>> = {
  route: T
  rawParams: Record<string, string>
}

export function findRouteMatch<
  T extends Extract<RouteLike, { fullPath: string }>,
>(
  /** The path to match against the route tree. */
  path: string,
  /** The `processedTree` returned by the initial `processRouteTree` call. */
  processedTree: ProcessedTree<T, any, any>,
  /** If `true`, allows fuzzy matching (partial matches), i.e. which node in the tree would have been an exact match if the `path` had been shorter? */
  fuzzy = false,
): RouteMatch<T> | null {
  const key = fuzzy ? path : `nofuzz\0${path}` // the main use for `findRouteMatch` is fuzzy:true, so we optimize for that case
  const cache = processedTree.matchCache
  const cached = cache.get(key)
  if (cached !== undefined) {
    return cached
  }
  path ||= '/'
  let result: RouteMatch<T> | null

  try {
    result = findMatch(path, processedTree.segmentTree, fuzzy)
  } catch (err) {
    if (err instanceof URIError) {
      result = null
    } else {
      throw err
    }
  }

  cache.set(key, result)
  return result
}

export interface ProcessRouteTreeResult<
  TRouteLike extends Extract<RouteLike, { fullPath: string }> & { id: string },
> {
  /** Should be considered a black box, needs to be provided to all matching functions in this module. */
  processedTree: ProcessedTree<TRouteLike, any, any>
  /** A lookup map of routes by their unique IDs. */
  routesById: Record<string, TRouteLike>
  /** A lookup map of routes by their trimmed full paths. */
  routesByPath: Record<string, TRouteLike>
}

/**
 * Processes a route tree into a segment trie for efficient path matching.
 * Also builds lookup maps for routes by ID and by trimmed full path.
 */
export function processRouteTree<
  TRouteLike extends Extract<RouteLike, { fullPath: string }> & {
    id: string
    init: (originalIndex: number) => void
  },
>(
  /** The root of the route tree to process. */
  routeTree: TRouteLike,
  /** Whether matching should be case sensitive by default (overridden by individual route options). */
  caseSensitive: boolean = false,
): ProcessRouteTreeResult<TRouteLike> {
  const routesById = {} as Record<string, TRouteLike>
  const routesByPath = {} as Record<string, TRouteLike>
  let index = 0
  const segmentTree = compileTree([routeTree], caseSensitive, (route) => {
    route.init(index)
    const { id, fullPath } = route
    if (id in routesById) {
      if (process.env.NODE_ENV !== 'production') {
        throw new Error(
          `Invariant failed: Duplicate routes found with id: ${String(id)}`,
        )
      }

      invariant()
    }

    routesById[id] = route
    if (index !== 0 && route.path) {
      const trimmedFullPath = trimPathRight(fullPath)
      if (!routesByPath[trimmedFullPath] || fullPath.endsWith('/')) {
        routesByPath[trimmedFullPath] = route
      }
    }
    index++
  })
  const processedTree: ProcessedTree<TRouteLike, any, any> = {
    segmentTree,
    singleCache: createSieveCache<string, AnySegmentNode<any>>(1000),
    matchCache: createSieveCache<string, RouteMatch<TRouteLike> | null>(1000),
    flatCache: null,
    masksTree: null,
  }
  return {
    processedTree,
    routesById,
    routesByPath,
  }
}

export function buildRouteBranch<T extends RouteLike>(route: T) {
  const list = [route]
  while (route.parentRoute) {
    route = route.parentRoute as T
    list.push(route)
  }
  return list.reverse()
}

type Capture = {
  depth: number
  part: number
  param: number
  splat: number | undefined
  params: Record<string, string>
}

type Candidate<T extends RouteLike> = {
  node: AnySegmentNode<T>
  skip: boolean
  index: number
  /** Existing 32-bit mask: depths 32 apart share a skip bit. */
  skipped: number
  statics: number
  /** Positional mask for param/optional segments with static affixes (ranks between statics and dynamics). */
  affixed: number
  dynamics: number
  optionals: number
  capture?: Capture
}

// An accepted leaf fixes the positions of its required suffix. Rebinding the
// adjacent optionals can only tie it. Stop at any other exit or earlier run:
// another suffix, index or alignment there can still win.
function discardTies<T extends RouteLike>(
  leaf: AnySegmentNode<T>,
  stack: Array<Candidate<T>>,
) {
  let optional = false
  let affixed = false
  for (let n: AnySegmentNode<T> | undefined = leaf; n; n = n.parent) {
    if (
      n.pathless ||
      n.wildcard ||
      (n !== leaf && n.route && n.index !== leaf) ||
      (n.dynamic?.length ?? 0) +
        (n.optional?.length ?? 0) +
        (n.static?.size ?? 0) +
        (n.staticInsensitive?.size ?? 0) +
        Number(!!n.index) !==
        Number(n !== leaf)
    ) {
      break
    }
    if (n.kind === SEGMENT_TYPE_OPTIONAL_PARAM) {
      if (n.prefix || n.suffix) {
        affixed = true
      } else if (affixed) {
        // Skipping a bare optional before a later affixed optional can improve `affixed`.
        break
      }
      optional = true
      if (last(stack)?.node === n) {
        stack.pop()
      }
    } else if (optional || n.kind === SEGMENT_TYPE_WILDCARD) {
      break
    }
  }
}

function findMatch<T extends RouteLike>(
  path: string,
  root: AnySegmentNode<T>,
  fuzzy = false,
) {
  if (path === '/' && root.index) {
    return {
      route: root.index.route!,
      rawParams: createNull() as Record<string, string>,
    }
  }
  const parts = path.split('/')
  const trailing = !last(parts)
  const end = parts.length - Number(trailing)
  let frame: Candidate<T> = {
    node: root,
    skip: false,
    index: 1,
    skipped: 0,
    statics: 0,
    affixed: 0,
    dynamics: 0,
    optionals: 0,
    capture: undefined,
  }
  const stack: Array<Candidate<T>> = []
  let next: Candidate<T> | undefined = frame
  let best: Candidate<T> | undefined
  let exact = false
  let branch: Array<AnySegmentNode<T>> | undefined
  let lower: string | undefined

  // Continue in place until a fork or a saved match needs the same frame.
  function push(child: AnySegmentNode<T>, omit = false) {
    if (next) {
      stack.push(next)
    }
    if (next || frame === best) {
      frame = { ...frame }
    }
    frame.node = child
    frame.skip = omit
    next = frame
  }

  function pushAll(children: Array<AnySegmentNode<T>>, omit = false) {
    const { index } = frame
    const part = parts[index]!
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i]!
      const { prefix, suffix, caseSensitive } = child
      if (!omit && (prefix || suffix)) {
        if (index === end) {
          continue
        }
        const wildcard = child.kind === SEGMENT_TYPE_WILDCARD
        const text =
          caseSensitive || (wildcard && !prefix)
            ? part
            : (lower ??= part.toLowerCase())
        if (prefix && !text.startsWith(prefix)) {
          continue
        }
        if (suffix) {
          if (wildcard) {
            // Slice before folding: Unicode lowercasing can change length.
            const tail = path.slice(-suffix.length)
            if (
              (caseSensitive ? tail : tail.toLowerCase()) !== suffix ||
              path.length - offset(index) < prefix!.length + suffix.length
            ) {
              continue
            }
          } else if (
            text.indexOf(suffix, text.length - suffix.length) < prefix!.length
          ) {
            continue
          }
        }
      }
      push(child, omit)
    }
  }

  let partIndex = 0
  let cursor = 0
  function offset(index: number) {
    while (partIndex < index) {
      cursor += parts[partIndex++]!.length + 1
    }
    while (partIndex > index) {
      cursor -= parts[--partIndex]!.length + 1
    }
    return cursor
  }

  // Build a branch only for a parser or the winner. Different alignments
  // of the same template reuse the branch but never a parser's input.
  function extract(candidate: Candidate<T>, validating = false) {
    const { node, skipped, capture: previous } = candidate
    // Keep fast properties on V8 for repeated copies of the same route's keys.
    const params: Record<string, string> = Object.setPrototypeOf({}, null)
    let depth = previous?.depth ?? 1
    let part = previous?.part ?? 1
    let param = previous?.param ?? 0
    let splat = previous?.splat
    if (node.data && depth <= node.depth) {
      const names = getParamNames(node.data)
      if (!branch || last(branch) !== node) {
        branch = new Array<AnySegmentNode<T>>(node.depth + 1)
        for (let n = node; n.parent; n = n.parent) {
          branch[n.depth] = n
        }
      }
      for (; depth <= node.depth; depth++) {
        const n = branch[depth]!
        const { kind } = n
        if (kind === SEGMENT_TYPE_WILDCARD) {
          // A splat advances the character cursor, but not the segment.
          // On resume, decode it again before copying inherited keys.
          const start = splat ?? offset(part)
          splat = start + (parts[part]?.length ?? 0)
          const value = decodeURIComponent(
            path.substring(
              start + n.prefix.length,
              path.length - n.suffix.length,
            ),
          )
          params['*'] = value
          params._splat = value
          break
        }
        if (
          kind === SEGMENT_TYPE_PARAM ||
          kind === SEGMENT_TYPE_OPTIONAL_PARAM
        ) {
          const key = names[param++]!
          if (kind === SEGMENT_TYPE_OPTIONAL_PARAM && skipped & (1 << depth)) {
            continue
          }
          const text = parts[part]!
          const value =
            n.prefix || n.suffix
              ? text.substring(n.prefix.length, text.length - n.suffix.length)
              : text
          if (value || kind === SEGMENT_TYPE_PARAM) {
            params[key] = value.includes('%')
              ? decodeURIComponent(value)
              : value
          }
        }
        if (kind !== SEGMENT_TYPE_PATHLESS && kind !== SEGMENT_TYPE_INDEX) {
          part++
        }
      }
    }
    if (previous) {
      Object.assign(params, previous.params)
    }
    if (validating) {
      candidate.capture = { params, depth, part, param, splat }
    }
    return params
  }

  function accepts(candidate: Candidate<T>) {
    let params
    try {
      params = extract(candidate, true)
    } catch {
      return false
    }
    try {
      return candidate.node.parse!(params) !== false
    } catch {
      // Only false rejects. The selected route surfaces parser errors.
      return true
    }
  }

  // Specificity order: statics > affixed > dynamics > optionals > index > depth.
  function outranks(candidate: Candidate<T>, prev: Candidate<T>) {
    return (
      (candidate.statics - prev.statics ||
        candidate.affixed - prev.affixed ||
        candidate.dynamics - prev.dynamics ||
        candidate.optionals - prev.optionals ||
        Number(candidate.node.kind === SEGMENT_TYPE_INDEX) -
          Number(prev.node.kind === SEGMENT_TYPE_INDEX) ||
        candidate.node.depth - prev.node.depth) > 0
    )
  }

  while (next || stack.length) {
    frame = next ?? stack.pop()!
    next = undefined
    const { node } = frame
    const { kind } = node
    const wildcard = kind === SEGMENT_TYPE_WILDCARD
    if (frame.skip) {
      frame.skipped |= 1 << node.depth
    } else if (wildcard) {
      frame.index = end
    } else if (node.parent && kind !== SEGMENT_TYPE_PATHLESS) {
      const weight = score(end - ++frame.index)
      if (kind === SEGMENT_TYPE_PATHNAME) {
        frame.statics += weight
      } else {
        if (node.prefix || node.suffix) {
          frame.affixed += weight
        }
        if (kind === SEGMENT_TYPE_PARAM) {
          frame.dynamics += weight
        } else {
          frame.optionals += weight
        }
      }
    }
    const { index, statics, dynamics, optionals } = frame
    const done = index === end
    // Even an all-static suffix cannot recover a lost higher bit. Preserve
    // the rounded sum for long URLs, and keep ties for the lower scores.
    if (
      exact &&
      best &&
      (wildcard && node.route
        ? !outranks(frame, best)
        : best.statics > statics &&
          best.statics > statics + (score(end - index) - 1))
    ) {
      continue
    }
    if (node.parse && !accepts(frame)) {
      continue
    }
    // An accepted index always beats its parent. Its capture cannot flow
    // into the parent's other children, which still compete on depth.
    let candidate = frame
    if (done && node.index) {
      const child = { ...frame, node: node.index }
      if (!node.index.parse || accepts(child)) {
        if (
          !dynamics &&
          !optionals &&
          !frame.skipped &&
          statics === score(end - 1) - 1
        ) {
          best = child
          exact = true
          break
        }
        candidate = child
      }
    }
    const full =
      done && (!trailing || path === '/' || candidate !== frame || wildcard)
    if (candidate.node.route && (full || (fuzzy && !exact))) {
      if (!best || (full && !exact) || outranks(candidate, best)) {
        best = candidate
        exact = full
      }
      if (full && optionals && stack.length) {
        discardTies(candidate.node, stack)
      }
    }

    // Push in reverse priority order. A skipped optional stays at this URL
    // position and must follow *all* the consuming siblings.
    lower = undefined
    if (node.wildcard) {
      pushAll(node.wildcard)
    }
    if (node.optional) {
      pushAll(node.optional, true)
      if (!done) {
        pushAll(node.optional)
      }
    }
    if (!done) {
      const part = parts[index]!
      if (part && node.dynamic) {
        pushAll(node.dynamic)
      }
      const insensitive = node.staticInsensitive?.get(
        lower ?? part.toLowerCase(),
      )
      if (insensitive) {
        push(insensitive)
      }
      const sensitive = node.static?.get(part)
      if (sensitive) {
        push(sensitive)
      }
    }
    if (node.pathless) {
      pushAll(node.pathless)
    }
  }
  if (!best) {
    return null
  }
  const rawParams = extract(best)
  if (!exact) {
    const start = offset(best.index)
    rawParams['**'] = decodeURIComponent(
      start === path.length ? '/' : path.slice(start),
    )
  }
  return { route: best.node.route!, rawParams }
}

function score(bit: number) {
  return bit < 31 ? 1 << bit : 2 ** bit
}
