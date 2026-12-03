export type RoutePathSegmentMetadata = {
  literalLeadingUnderscore?: boolean
  literalTrailingUnderscore?: boolean
}

/**
 * A route file (or a file-less virtual route) as the scan of the routes
 * directory and the virtual route config finds it. The scanners create new
 * nodes on every scan; the tree model works on its own copies.
 */
export type RouteNode = {
  filePath: string
  fullPath: string
  variableName: string
  _fsRouteType: FsRouteType
  routePath?: string
  originalRoutePath?: string
  cleanedPath?: string
  path?: string
  isNonPath?: boolean
  isVirtualParentRoute?: boolean
  isVirtual?: boolean
  children?: Array<RouteNode>
  parent?: RouteNode
  /**
   * For virtual routes: the routePath of the explicit parent from virtual config.
   * Used to prevent auto-nesting siblings based on path prefix matching (#5822, #5431).
   * Falls back to path-based inference if the explicit parent is not found
   * (e.g., when the parent is a virtual file-less route that gets filtered out).
   */
  _virtualParentRoutePath?: string
  /** The route file is named by a virtual route config (`virtualRouteConfig`, `__virtual.ts`), not found by a directory listing: it must exist. */
  _namedByConfig?: true
  /** A lazy `.vue` file (`about.lazy.vue`, `about/lazy.vue`), scanned as its route's `component` piece (SPEC J1.17). */
  _lazyVue?: true
  /** Internal routePath segment metadata for escaped or explicit literal syntax. */
  _routePathSegmentMetadata?: Array<RoutePathSegmentMetadata | undefined>
}

/** The directories a scan lists files of besides the routes directory, each recorded before it is read. */
export interface ScanRoots {
  /** The directories of `physical()` mounts. */
  physicalDirectories: Array<string>
  /** The directories of the `__virtual.*` modules the scan evaluated (each may list any file under its directory). */
  subtreeDirectories: Array<string>
}

export interface GetRouteNodesResult extends ScanRoots {
  rootRouteNode?: RouteNode
  routeNodes: Array<RouteNode>
}

/**
 * The route options a route file piece defines (`posts.component.tsx`,
 * deprecated for `posts.lazy.tsx`), in the order code splitting lists them
 * (router-plugin's `splitRouteIdentNodes`). The one list of them.
 */
export const routeOptionPieces = [
  'loader',
  'component',
  'pendingComponent',
  'errorComponent',
  'notFoundComponent',
] as const

/** The pieces a route file suffix names: the route options and `lazy` (`posts.lazy.tsx`). */
export const routePieces = [...routeOptionPieces, 'lazy'] as const

export type RoutePieceName = (typeof routePieces)[number]

/** A scanned file's kind; the pieces other than `lazy` are deprecated. */
export type FsRouteType =
  | '__root'
  | 'static'
  | 'layout'
  | 'pathless_layout'
  | RoutePieceName

/**
 * The option keys of a route file's `createFileRoute(...)({...})` call
 * (SPEC J1.9). `unknown` is set whenever a key may have been missed (a
 * spread, a computed key that is not a string, options that are not an
 * object literal, a route not created by the router's constructor):
 * consumers must then assume any option may be present.
 */
export interface RouteProps {
  readonly known: ReadonlySet<string>
  readonly unknown: boolean
}

/** A route of the tree model (`TreeModel`), rebuilt on every generation. */
export interface ModelRoute {
  /** The route's file route id: the `createFileRoute('…')` argument and the `FileRoutesByPath` key. */
  readonly routePath: string
  /** The `id` the router gives the route. */
  readonly id: string
  /** The `fullPath` the router gives the route. */
  readonly fullPath: string
  /** The `to` the router gives the route. */
  readonly to: string
  /** The `id` option the tree passes (relative to the parent). */
  readonly relativeId: string
  /** The `path` option the tree passes; undefined for a pathless route. */
  readonly pathOption: string | undefined
  /** The path the route types (`FileRoutesByPath` `path`). */
  readonly typePath: string
  readonly variableName: string
  readonly kind: FsRouteType
  /** Whether the route adds no path segment (pathless layouts, groups). */
  readonly isNonPath: boolean
  /** The route file (absolute path); undefined for a route the tree creates without one (lazy-only or piece-only routes). */
  readonly file: string | undefined
  readonly parent: ModelRoute | undefined
  readonly children: ReadonlyArray<ModelRoute>
  /** Lazily loaded files of the route, by option (absolute paths). */
  readonly pieces: Readonly<Partial<Record<RoutePieceName, string>>>
  /** What the route file's `Route` options record; undefined for a route without a route file (nothing is known: its lazy file or pieces may hold any option). */
  readonly props: RouteProps | undefined
}

/**
 * The route tree, as a pure function of the scan and the facts of each route
 * file. The runtime tree and its types are both printed from it.
 */
export interface TreeModel {
  readonly root: {
    readonly file: string
    readonly pieces: Readonly<Partial<Record<RoutePieceName, string>>>
  }
  /** Every route but the root, in a deterministic order (parents before children within a depth). */
  readonly routes: ReadonlyArray<ModelRoute>
  /** The root route's children. */
  readonly children: ReadonlyArray<ModelRoute>
  /**
   * The routes in the order they were attached to the tree: which route a
   * full path or `to` shared by several routes stands for in the types is
   * decided in this order.
   */
  readonly attachOrder: ReadonlyArray<ModelRoute>
}

export type GetRoutesByFileMapResultValue = {
  routeId: string
  /** The file's kind in the tree: the root route, a route file, or a `.lazy` route file. */
  kind: 'root' | 'file' | 'lazy'
  /**
   * The file's `Route` is the router package's `createFileRoute` /
   * `createLazyFileRoute` call, found by binding (not the app's own
   * constructor, a re-export or an import): a consumer may take the value of
   * that export as a route it knows without reading the file.
   */
  routerConstructor: boolean
}
/**
 * The route files of the tree (scanned and real paths) and their route ids:
 * a snapshot. The generator replaces it (a new object) only when an entry
 * changed; the same object again is the same registry, which is how the
 * plugins dedupe publications. Never mutated.
 */
export type GetRoutesByFileMapResult = ReadonlyMap<
  string,
  GetRoutesByFileMapResultValue
>
