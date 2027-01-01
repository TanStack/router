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
const SEGMENT_TYPE_PATHLESS = 5 // only used in matching to represent the parser of a route that needs a node of its own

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

/** Parse one segment of a route template. */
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

/** The end of the segment that starts at `start`. */
function segmentEnd(path: string, start: number) {
  const end = path.indexOf('/', start)
  return end < 0 ? path.length : end
}

/**
 * Compile a route template for `interpolatePath`: its literal text and its
 * dynamic segments, which include the slash before them.
 */
export function parseSegments(path: string): RouteInterpolation {
  const segments: RouteInterpolation = []
  if (path.endsWith('/')) {
    path = path.slice(0, -1)
  }
  let literal = 0
  for (let start = 0, end; start <= path.length; start = end + 1) {
    end = segmentEnd(path, start)
    const segment = parseSegment(path, start, end)
    if (typeof segment !== 'string') {
      segment[2 /* prefix */] = '/' + segment[2 /* prefix */]
      segments.push(path.slice(literal, start - 1), segment)
      if (segment[0 /* kind */] === SEGMENT_TYPE_WILDCARD) {
        // It consumes the rest of the template, too.
        return segments
      }
      literal = end
    }
  }
  if (literal < path.length) {
    segments.push(path.slice(literal))
  }
  return segments
}

function foldCase(text: string, caseSensitive: boolean) {
  return caseSensitive ? text : text.toLowerCase()
}

/** The most specific segment comes first. */
function sortDynamic<T extends RouteLike>(
  a: DynamicSegmentNode<T>,
  b: DynamicSegmentNode<T>,
) {
  return (
    b.rank - a.rank ||
    Number(b.caseSensitive) - Number(a.caseSensitive) ||
    b.prefix.length - a.prefix.length ||
    b.suffix.length - a.suffix.length ||
    // Segments of the same shape: the parser at the end of a route decides.
    b.priority - a.priority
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
    | typeof SEGMENT_TYPE_OPTIONAL_PARAM
    | typeof SEGMENT_TYPE_PATHLESS,
  caseSensitive: boolean,
  prefix: string,
  suffix: string,
  position: number,
  priority: number,
): DynamicSegmentNode<T>
function createSegmentNode<T extends RouteLike>(
  parent?: AnySegmentNode<T>,
  kind: ExtendedSegmentKind = SEGMENT_TYPE_PATHNAME,
  caseSensitive?: boolean,
  prefix?: string,
  suffix?: string,
  position?: number,
  priority?: number,
): SegmentNode<T> {
  if (parent) {
    // The text of a wildcard has no fixed length: count it as several exits.
    parent.exits += kind === SEGMENT_TYPE_WILDCARD ? 2 : 1
  }
  return {
    kind,
    depth: parent ? parent.depth + 1 : 0,
    exits: 0,
    leaf: null,
    pathless: null,
    index: null,
    static: null,
    staticInsensitive: null,
    dynamic: null,
    optional: null,
    wildcard: null,
    route: null,
    names: null,
    parent,
    parse: null,
    caseSensitive,
    prefix,
    suffix,
    position,
    rank: -Infinity,
    priority,
  }
}

type StaticSegmentNode<T extends RouteLike> = SegmentNode<T> & {
  kind: typeof SEGMENT_TYPE_PATHNAME | typeof SEGMENT_TYPE_INDEX
}

type DynamicSegmentNode<T extends RouteLike> = SegmentNode<T> & {
  kind:
    | typeof SEGMENT_TYPE_PARAM
    | typeof SEGMENT_TYPE_WILDCARD
    | typeof SEGMENT_TYPE_OPTIONAL_PARAM
    | typeof SEGMENT_TYPE_PATHLESS
  prefix: string
  suffix: string
  caseSensitive: boolean
  position: number
  priority: number
}

type AnySegmentNode<T extends RouteLike> =
  | StaticSegmentNode<T>
  | DynamicSegmentNode<T>

type SegmentNode<T extends RouteLike> = {
  kind: ExtendedSegmentKind
  prefix?: string
  suffix?: string
  caseSensitive?: boolean
  /** The place of a dynamic segment in the names of its routes. */
  position?: number
  /** The `params.priority` of `parse`, or -Infinity without a parser. */
  rank: number
  /** The same for the parser of its route, which can end on a later node. */
  priority?: number

  /** Parsers that decide about this node's URL, but only for their routes. */
  pathless: Array<DynamicSegmentNode<T>> | null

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

  /** The params of the route that ends here, or of its parse gate. */
  names: Array<string> | null

  parent: AnySegmentNode<T> | undefined

  /** Decides between routes with the same score. */
  depth: number

  /** How many ways lead on from this node. */
  exits: number

  /**
   * The end of the only way on from an optional segment, when it leads through
   * other optionals and then required segments: every choice of these
   * optionals ties. The first match of its route finds it out.
   */
  leaf: AnySegmentNode<T> | null

  /** route.options.params.parse function, set on the last node of the route */
  parse: ((params: Record<string, string>) => unknown) | null | undefined
}

type RouteLike = {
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

type RouteMatch<T extends RouteLike> = {
  route: T
  rawParams: Record<string, string>
}

/** A segment tree and what has been matched against it. */
type MatchTree<T extends RouteLike> = {
  segmentTree: AnySegmentNode<T>
  matchCache: SieveCache<string, RouteMatch<T> | null>
}

export type ProcessedTree<
  TTree extends Extract<RouteLike, { fullPath: string }>,
  TFlat extends Extract<RouteLike, { from: string }>,
  TSingle extends Extract<RouteLike, { from: string }>,
> = MatchTree<TTree> & {
  /** The `routeMasks`. Their first use compiles them. */
  masks?: MatchTree<TFlat>
  /** @deprecated keep until v2 so that `router.matchRoute` can keep not caring about the actual route tree */
  singleCache: SieveCache<string, AnySegmentNode<TSingle>>
}

function compileTree<T extends RouteLike>(
  routes: Array<T>,
  defaultCaseSensitive: boolean,
  register?: (route: T) => void,
) {
  const root = createSegmentNode<T>()
  /** Each dynamic sibling list is recorded once, when it first needs sorting. */
  const lists: Array<Array<DynamicSegmentNode<T>>> = []

  function visit(
    route: T,
    node: AnySegmentNode<T>,
    /** Where the part of the route's own path starts. */
    start: number,
    names: Array<string>,
  ) {
    register?.(route)
    const path = route.fullPath ?? route.from
    const { length } = path
    const { options, children } = route
    const caseSensitive = options?.caseSensitive ?? defaultCaseSensitive
    const parse = options?.params?.parse ?? options?.parseParams
    // Routes with a parser come first.
    const priority = parse ? (options?.params?.priority ?? 0) : -Infinity
    /** The node of the last dynamic segment. With a parser no route shares it. */
    let own: AnySegmentNode<T> | undefined

    function add(
      siblings: Array<DynamicSegmentNode<T>>,
      kind: DynamicSegmentNode<T>['kind'],
      sensitive = false,
      before = '',
      after = '',
    ) {
      const child = createSegmentNode(
        node,
        kind,
        sensitive,
        before,
        after,
        names.length,
        priority,
      )
      if (siblings.push(child) === 2) {
        lists.push(siblings)
      }
      return child
    }

    while (start < length) {
      const end = segmentEnd(path, start)
      const segment = parseSegment(path, start, end)
      start = end + 1
      if (typeof segment === 'string') {
        const map: Map<string, StaticSegmentNode<T>> = caseSensitive
          ? (node.static ??= new Map())
          : (node.staticInsensitive ??= new Map())
        const key = foldCase(segment, caseSensitive)
        let child = map.get(key)
        if (!child) {
          child = createSegmentNode(node)
          map.set(key, child)
        }
        node = child
        continue
      }
      const [kind, key, prefix, suffix = ''] = segment
      if (kind === SEGMENT_TYPE_WILDCARD) {
        start = length + 1
      }
      const sensitive = caseSensitive && !!(prefix || suffix)
      const before = foldCase(prefix, sensitive)
      const after = foldCase(suffix, sensitive)
      const siblings: Array<DynamicSegmentNode<T>> =
        kind === SEGMENT_TYPE_PARAM
          ? (node.dynamic ??= [])
          : kind === SEGMENT_TYPE_OPTIONAL_PARAM
            ? (node.optional ??= [])
            : (node.wildcard ??= [])
      // Routes with a parser and wildcard aliases compete separately.
      const shared =
        parse || kind === SEGMENT_TYPE_WILDCARD
          ? undefined
          : siblings.find(
              (sibling) =>
                sibling.priority === priority &&
                sibling.caseSensitive === sensitive &&
                sibling.prefix === before &&
                sibling.suffix === after,
            )
      node = own = shared ?? add(siblings, kind, sensitive, before, after)
      // A wildcard consumes the rest of the template, too.
      if (last(names) !== '*') {
        names = [...names, kind === SEGMENT_TYPE_WILDCARD ? '*' : key]
      }
    }

    const isLeaf = (route.path || !children) && !route.isRoot
    if (isLeaf && path.endsWith('/')) {
      node = node.index = createSegmentNode(node, SEGMENT_TYPE_INDEX)
      // An index beats the other routes with the same score.
      node.depth += 1e6
    } else if (parse && node !== own) {
      // The parser must not reject the other routes of a shared node.
      node = add((node.pathless ??= []), SEGMENT_TYPE_PATHLESS)
      // It does not make its route more specific than theirs.
      node.depth--
    }

    // A pathless route without a parser ends on the node of its parent.
    if (parse) {
      node.parse = parse
      node.rank = priority
    }
    // A shared candidate keeps the original names of its first terminal route.
    if (!node.route) {
      node.names = names
      if (isLeaf) {
        node.route = route
      }
    }
    if (children) {
      for (const child of children) {
        visit(child as T, node, start, names)
      }
    }
  }

  for (const route of routes) {
    visit(route, root, 1, [])
  }
  for (const siblings of lists) {
    siblings.sort(sortDynamic)
  }
  return root
}

/** Compiles the `from` paths of the route masks. */
export function processRouteMasks<
  TRouteLike extends Extract<RouteLike, { from: string }>,
>(routeList: Array<TRouteLike>): MatchTree<TRouteLike> {
  return {
    segmentTree: compileTree(routeList, false),
    matchCache: createSieveCache(1000),
  }
}

/**
 * @deprecated keep until v2 so that `router.matchRoute` can keep not caring about the actual route tree
 */
export function findSingleMatch(
  from: string,
  caseSensitive: boolean,
  fuzzy: boolean | undefined,
  path: string,
  processedTree: ProcessedTree<any, any, { from: string }>,
) {
  from ||= '/'
  const key = caseSensitive ? `case\0${from}` : from
  const cache = processedTree.singleCache
  let tree = cache.get(key)
  if (!tree) {
    tree = compileTree([{ from }], caseSensitive)
    cache.set(key, tree)
  }
  return findMatch(path, tree, fuzzy)
}

export function findRouteMatch<T extends RouteLike>(
  /** The path to match against the tree. */
  path: string,
  /** The `processedTree` of the routes, or its `masks`. */
  { matchCache, segmentTree }: MatchTree<T>,
  /** If `true`, allows fuzzy matching (partial matches), i.e. which node in the tree would have been an exact match if the `path` had been shorter? */
  fuzzy = false,
): RouteMatch<T> | null {
  let match = matchCache.get(path)
  if (match === undefined) {
    match = findMatch(path, segmentTree, true)
    matchCache.set(path, match)
  }
  // The rest of the URL marks a partial match.
  return match && (fuzzy || !('**' in match.rawParams)) ? match : null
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
    init: () => void
  },
>(
  /** The root of the route tree to process. */
  routeTree: TRouteLike,
  /** Whether matching should be case sensitive by default (overridden by individual route options). */
  caseSensitive: boolean = false,
): ProcessRouteTreeResult<TRouteLike> {
  const routesById = {} as Record<string, TRouteLike>
  const routesByPath = {} as Record<string, TRouteLike>
  const segmentTree = compileTree([routeTree], caseSensitive, (route) => {
    route.init()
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
    if (route !== routeTree && route.path) {
      const trimmedFullPath = trimPathRight(fullPath)
      if (!routesByPath[trimmedFullPath] || fullPath.endsWith('/')) {
        routesByPath[trimmedFullPath] = route
      }
    }
  })
  const processedTree: ProcessedTree<TRouteLike, any, any> = {
    segmentTree,
    singleCache: createSieveCache<string, AnySegmentNode<any>>(1000),
    matchCache: createSieveCache<string, RouteMatch<TRouteLike> | null>(1000),
  }
  return {
    processedTree,
    routesById,
    routesByPath,
  }
}

type Candidate<T extends RouteLike> = {
  node: AnySegmentNode<T>
  start: number
  texts: Array<string | undefined>
  statics: number
  dynamics: number
}

function findMatch<T extends RouteLike>(
  path: string,
  root: AnySegmentNode<T>,
  fuzzy?: boolean,
) {
  path ||= '/'
  const parts = path.split('/')
  const trailing = !last(parts)
  const end = parts.length - Number(trailing)
  /** What the dynamic segments above the visited node consume. */
  const texts: Array<string | undefined> = []
  let best: Candidate<T> | undefined
  let exact = false
  /** The route that the last step has accepted. */
  let accepted: AnySegmentNode<T> | undefined

  /** The decoded params, or nothing when the URL has a malformed escape. */
  function extract(names: Array<string>, values: typeof texts) {
    const params: Record<string, string> = createNull()
    try {
      for (let i = 0; i < names.length; i++) {
        let text = values[i]
        if (text !== undefined) {
          const name = names[i]!
          if (text.includes('%')) {
            text = decodeURIComponent(text)
            // Each parser and the result ask for it. Text that still has a
            // percent sign stays encoded: it would be decoded twice.
            if (!text.includes('%')) {
              values[i] = text
            }
          }
          params[name] = text
          if (name === '*') {
            params._splat = text
          }
        }
      }
      return params
    } catch {
      return
    }
  }

  /** Whether a dynamic segment fits. Remembers the text that it consumes. */
  function takes(
    { kind, prefix, suffix, caseSensitive, position }: DynamicSegmentNode<T>,
    text: string,
  ) {
    if (prefix || suffix) {
      const valueEnd = text.length - suffix.length
      // Slice before folding: Unicode lowercasing can change length.
      if (
        valueEnd < prefix.length ||
        foldCase(text.slice(0, prefix.length), caseSensitive) !== prefix ||
        foldCase(text.slice(valueEnd), caseSensitive) !== suffix
      ) {
        return false
      }
      text = text.slice(prefix.length, valueEnd)
    }
    texts[position] =
      text || kind !== SEGMENT_TYPE_OPTIONAL_PARAM ? text : undefined
    return true
  }

  /** Above 0 when a route with these scores beats the best one so far. */
  function compare(
    { depth }: AnySegmentNode<T>,
    statics: number,
    dynamics: number,
  ) {
    return best
      ? statics - best.statics ||
          dynamics - best.dynamics ||
          depth - best.node.depth
      : 1
  }

  /**
   * Tries the routes at and below a node, in the order of their priority: the
   * first one of several with the same scores wins.
   */
  function visit(
    node: AnySegmentNode<T>,
    index: number,
    /** Where the segment with this index starts in the path. */
    start: number,
    /** One bit for each position. */
    statics: number,
    /** Two bits for each position: 2 is a param, 1 an optional param. */
    dynamics: number,
    /** Halves with each segment. All that are left weigh less together. */
    weight: number,
  ) {
    accepted = undefined
    const { kind, route } = node
    const wildcard = kind === SEGMENT_TYPE_WILDCARD
    const isIndex = kind === SEGMENT_TYPE_INDEX
    const done = index === end
    if (isIndex && !node.names!.length) {
      // Nothing beats an index that the URL spells out.
      statics = Infinity
    }
    // Even an all-static suffix cannot recover a lost higher bit.
    if (
      exact &&
      (wildcard
        ? compare(node, statics, dynamics) <= 0
        : best!.statics >= statics + weight)
    ) {
      return
    }
    if (node.parse) {
      const params = extract(node.names!, texts)
      try {
        if (!params || node.parse(params) === false) {
          return
        }
      } catch {
        // Only false rejects. The selected route surfaces parser errors.
      }
    }
    if (node.pathless) {
      for (const child of node.pathless) {
        visit(child, index, start, statics, dynamics, weight)
      }
    }
    const full = done && (!trailing || end < 2 || isIndex || wildcard)
    if (route && (full || (fuzzy && !exact))) {
      if ((full && !exact) || compare(node, statics, dynamics) > 0) {
        best = {
          node,
          start,
          texts: texts.slice(),
          statics,
          dynamics,
        }
        exact = full
      }
      if (full) {
        accepted = node
        // Stop at any other exit or earlier run: another suffix, index or
        // alignment there can still win.
        for (
          let n: AnySegmentNode<T> | undefined = node, run = false;
          n &&
          !n.leaf &&
          n.exits === (n === node ? 0 : 1) &&
          (!run || n.kind === SEGMENT_TYPE_OPTIONAL_PARAM);
          n = n.parent
        ) {
          run = n.kind === SEGMENT_TYPE_OPTIONAL_PARAM
          n.leaf = node
        }
      }
    }

    if (done && node.index) {
      visit(node.index, index, start, statics, dynamics, weight)
    }
    if (!done) {
      const part = parts[index]!
      const next = index + 1
      const after = start + part.length + 1
      const half = weight / 2
      const sensitive = node.static?.get(part)
      if (sensitive) {
        visit(sensitive, next, after, statics + half, dynamics, half)
      }
      const insensitive = node.staticInsensitive?.get(part.toLowerCase())
      if (insensitive) {
        visit(insensitive, next, after, statics + half, dynamics, half)
      }
      if (part && node.dynamic) {
        for (const child of node.dynamic) {
          if (takes(child, part)) {
            visit(child, next, after, statics, dynamics + 2 * half * half, half)
          }
        }
      }
      if (node.optional) {
        for (const child of node.optional) {
          if (takes(child, part)) {
            visit(child, next, after, statics, dynamics + half * half, half)
          }
        }
      }
    }
    if (node.optional) {
      for (const child of node.optional) {
        // Left out, an optional with one route can only tie its last match.
        if (child.leaf !== accepted) {
          // A skipped optional stays at this URL position.
          texts[child.position] = undefined
          visit(child, index, start, statics, dynamics, weight)
        }
      }
    }
    if (node.wildcard) {
      for (const child of node.wildcard) {
        if (takes(child, path.slice(start))) {
          visit(child, end, path.length, statics, dynamics, weight)
        }
      }
    }
  }

  // Weights are small integers for 15 segments, and exact fractions below.
  visit(root, 1, 1, 0, 0, 32768)
  if (best) {
    let names = best.node.names!
    if (!exact) {
      best.texts[names.length] = path.slice(best.start) || '/'
      names = [...names, '**']
    }
    const rawParams = extract(names, best.texts)
    if (rawParams) {
      return { route: best.node.route!, rawParams }
    }
  }
  return null
}
