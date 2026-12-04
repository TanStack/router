import { ownersLast } from '@tanstack/router-generator'
import { SERVER_PROP } from './constants'
import { createTreePaths } from './tree-paths'
import type {
  Generator,
  GeneratorPlugin,
  ModelRoute,
  TreeModel,
} from '@tanstack/router-generator'

/**
 * The options of `route` when its route file records them all (SPEC J1.9):
 * none for a route whose options may hold a key the generator could not
 * read (a spread, a computed key), or with a lazy file or piece
 * (`posts.lazy.tsx`, `posts.component.vue`) holding more.
 */
export function knownOptionsOf(route: ModelRoute) {
  return route.props &&
    !route.props.unknown &&
    Object.keys(route.pieces).length === 0
    ? route.props.known
    : undefined
}

/** Whether the route file of `route` records only server options (SPEC J2.15). */
function isServerOnly(route: ModelRoute) {
  const known = knownOptionsOf(route)
  return known?.size === 1 && known.has(SERVER_PROP)
}

/**
 * The client's route tree: without the routes that are server-only and
 * have only server-only descendants (SPEC J2.15). Every other route stays,
 * with the ancestors a surviving route needs, each sibling list in the
 * generator's order of what is left (`ownersLast`: a pathless layout whose
 * routes below were all pruned owns no URL now, and goes before the index
 * route beside it; children are pruned before their parent is ordered).
 * The copies' `parent` is the parent's copy.
 */
function pruneServerOnlyRoutes(model: TreeModel): TreeModel {
  const kept = new Map<ModelRoute, ModelRoute>()
  const prune = (
    route: ModelRoute,
    parent: ModelRoute | undefined,
  ): ModelRoute | null => {
    const copy: { -readonly [K in keyof ModelRoute]: ModelRoute[K] } = {
      ...route,
      parent,
    }
    copy.children = ownersLast(
      route.children
        .map((child) => prune(child, copy))
        .filter((child): child is ModelRoute => child !== null),
    )
    if (copy.children.length === 0 && isServerOnly(route)) {
      return null
    }
    kept.set(route, copy)
    return copy
  }
  const children = ownersLast(
    model.children
      .map((child) => prune(child, child.parent))
      .filter((child): child is ModelRoute => child !== null),
  )
  const keep = (routes: ReadonlyArray<ModelRoute>) =>
    routes.flatMap((route) => {
      const copy = kept.get(route)
      return copy ? [copy] : []
    })
  return {
    root: model.root,
    routes: keep(model.routes),
    children,
    attachOrder: keep(model.attachOrder),
  }
}

/** The client's route tree module, and the route files it left out. */
export interface ClientRouteTreeCode {
  code: string
  dependencies: Array<string>
}

/**
 * Serves the client route tree of a generator (bundler-neutral: the hosts
 * serve `code()` for the route tree module, named by one of `paths()`, in
 * the client environment) and tells when its routes change without the route tree
 * file changing (an edit that makes a route server-only, or a page again).
 * The module has the generator's header and the app's own footer lines
 * (`footer`), not Start's type blocks.
 * `code()` also gives the files of the routes it left out: the tree read
 * them without importing them, so the hosts declare them as the tree
 * module's dependencies (an edit that makes one a page rebuilds the
 * client's tree; the route files it kept are client modules already).
 */
export function createClientRouteTree(opts: {
  /** The configured route tree file. */
  treeFile: () => string
  footer: () => ReadonlyArray<string>
  onClientRoutesChange?: () => void
}) {
  let generator: Generator | undefined
  let routeIds: string | undefined
  /** The pruned tree of the last model asked for (a model is never mutated). */
  let last: { model: TreeModel; pruned: TreeModel } | undefined
  const prunedOf = (model: TreeModel) => {
    if (last?.model !== model) {
      last = { model, pruned: pruneServerOnlyRoutes(model) }
    }
    return last.pruned
  }

  const plugin: GeneratorPlugin = {
    name: 'start-client-tree-plugin',
    init({ generator: instance }) {
      generator = instance
    },
    onRouteTreeChanged({ model }) {
      const next = prunedOf(model)
        .routes.map((route) => route.id)
        .join('\n')
      if (routeIds !== undefined && routeIds !== next) {
        opts.onClientRoutesChange?.()
      }
      routeIds = next
    },
  }

  return {
    plugin,
    /** The paths of the tree module (`createTreePaths`: configured, and real). */
    paths: createTreePaths(opts.treeFile, () => generator?.treeDigest()),
    /** Whether a generator made it (a Vite test run of a project without routes has none). */
    hasGenerator: () => generator !== undefined,
    async code(): Promise<ClientRouteTreeCode> {
      if (!generator) {
        throw new Error('Generator instance not initialized')
      }
      const model = await generator.getTreeModel()
      if (!model) {
        throw new Error('Route tree not generated')
      }
      const pruned = prunedOf(model)
      const kept = new Set(pruned.routes.map((route) => route.id))
      return {
        code: generator.printRouteTree(pruned, {
          disableTypes: true,
          footer: opts.footer(),
        }),
        dependencies: model.routes.flatMap((route) =>
          !kept.has(route.id) && route.file ? [route.file] : [],
        ),
      }
    },
  }
}
