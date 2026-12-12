'use client'

import * as React from 'react'
import { Activity } from 'react'
import { createAtom, useSelector } from '@tanstack/react-store'
import { rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { routerContext } from './routerContext'
import { matchContext } from './matchContext'
import { Match, renderPending } from './Match'
import { renderRouteNotFound } from './renderRouteNotFound'
import type { Atom } from '@tanstack/react-store'
import type {
  AnyRouteMatch,
  AnyRouter,
  CacheEvictFn,
  CacheLifecycleEvent,
  ParsedLocation,
  PreloadTrigger,
  RouterState,
} from '@tanstack/router-core'

declare module '@tanstack/router-core' {
  interface UpdatableRouteOptionsMatchExtensions<TMatch> {
    /**
     * Whether `@tanstack/react-router/view-cache` keeps this route's UI mounted
     * in a hidden `<Activity>` after navigating away. `false` never caches or
     * prerenders it, `true` or an object caches it, and omitting it uses the
     * outlet's `defaultViewCache`. The object's `revisit` overrides the
     * outlet's. Its `prerender: false` never prerenders the route and
     * `prerender: true` prerenders it when the link or call does not decide.
     * A function receives the match and returns either form; it can run
     * several times per navigation, so keep it pure.
     */
    viewCache?:
      | boolean
      | RouteViewCache
      | ((match: TMatch) => boolean | RouteViewCache)
  }
  interface PreloadOptionExtensions {
    /**
     * Separate triggers for loader data and UI prerendering. An omitted
     * `data` trigger inherits `defaultPreload`.
     */
    split: {
      data?: PreloadTrigger
      prerender?: false | PreloadTrigger
    }
  }
  interface PreloadRouteOptionsExtensions {
    /** Explicitly enables or disables UI prerendering for this preload. */
    prerender?: boolean
  }
  interface NavigateOptionsExtensions {
    /**
     * How this navigation revisits a route whose view is cached, overriding
     * the route's and the outlet's `revisit`. Back and forward ignore it.
     *
     * @experimental
     */
    viewCache?: ViewCacheRevisit
  }
}

/**
 * How a navigation that is not back or forward revisits a route whose view
 * is cached: `'reuse'` reveals the most recently hidden view, `'fresh'`
 * mounts a new one and keeps the hidden views for back and forward.
 */
export type ViewCacheRevisit = 'reuse' | 'fresh'

/** The object form of a route's `viewCache` option, which caches the route. */
export interface RouteViewCache {
  revisit?: ViewCacheRevisit
  prerender?: boolean
}

/** Speculative hidden rendering of preloaded routes, see `viewCachePrerender`. */
export interface ViewCachePrerender {
  /** @internal renders a preload into the outlet that would present it */
  w: (registry: any, event: any) => void
  /** @internal whether undecided preloads prerender (`mode: 'opt-out'`) */
  d: boolean
}

export interface ViewCacheOptions {
  /**
   * Returns the hidden route trees to unmount. Receives each tree's top match,
   * most recently used first, with `preload` marking prerendered trees that
   * were not visited since.
   *
   * @default retainByCount({ maxVisited: 5, maxPreloaded: 2 })
   */
  evict?: CacheEvictFn
  /** @default 'reuse' */
  revisit?: ViewCacheRevisit
  /**
   * Whether routes without a `viewCache` option keep their UI.
   *
   * @default true
   */
  defaultViewCache?: boolean
  /** Prerenders preloaded routes hidden, created by `viewCachePrerender`. */
  prerender?: ViewCachePrerender
}

export interface ViewCacheOutletProps extends Omit<
  ViewCacheOptions,
  'prerender'
> {
  /** Overrides the router-wide `prerender`; `false` turns it off. */
  prerender?: ViewCachePrerender | false
}

type Listener = (value?: any) => void
type Source<T> = {
  get: () => T
  subscribe: (listener: (value: T) => void) => { unsubscribe: () => void }
}

/**
 * The settled router state a dormant slot presents. Shared by every slot
 * hidden together.
 */
type Lane = RouterState & { ids: Array<string> }

/** The registry or a slot: owns at most one child view cache outlet. */
type Node = {
  /** the child outlet's slots */
  c: Array<Slot>
  /** the child outlet's active slot */
  A?: Slot
  /** lazily created atom bumped when `c` or `A` changes */
  a?: Atom<number>
  /** lazily created view over `a` for the child outlet */
  v?: Source<number>
  /** the child outlet's parent route id */
  P?: string
  /** the child outlet's own `evict` */
  p?: CacheEvictFn
  /** the child outlet's own `revisit` */
  R?: ViewCacheRevisit
  /** the child outlet's own `defaultViewCache` */
  D?: boolean
  /** the child outlet's own `prerender` */
  f?: ViewCachePrerender | false
  /** dormant: the lane a slot is pinned to, never set on the registry */
  L?: Lane
  /** listeners React disconnected while dormant (only on slots) */
  d?: Array<Listener>
}

type Slot = Node & {
  /** id of its match; `'fresh'` revisits can hide several views per match */
  k: string
  /** React key: a re-created slot never reuses an evicted fiber */
  n: number
  /** route id */
  r: string
  /** history entries it was visible at */
  h: Set<unknown>
  /** owner: the node whose child outlet presents this slot; cleared on dispose */
  o?: Node
  /** committed visible */
  y?: boolean
  /**
   * committed
   * TODO(react/react#37965): remove with the deferral in `remove`
   */
  w?: boolean
  /**
   * doomed: removed after its first commit
   * TODO(react/react#37965): remove with the deferral in `remove`
   */
  g?: boolean
  /** blocked from caching: 1 until revalidated (stale), 2 for good (blocked) */
  e?: 1 | 2
  /** cached provider subtree for this slot's current lens */
  b?: React.ReactNode
  lens: ViewCacheRouter
  /** while dormant: the top match of the hidden tree, `preload` marking a prerender */
  match?: AnyRouteMatch
}

type Registry = Node & {
  r: AnyRouter
  /** the router-wide outlet's options, `undefined` without one */
  o?: ViewCacheOptions
  /** dormant slots, least recently hidden first */
  l: Set<Slot>
  /** a prerender of some outlet, used only when `<ViewCacheOutlet>` is mounted */
  s?: ViewCachePrerender
  /** local `<ViewCacheOutlet>` mount hook, set only when `<ViewCacheOutlet>` is used */
  m?: (owner: Slot | undefined, routeId: string) => void
  /** history entry of the last commit */
  K?: unknown
  /** history index of entry `K` */
  I?: number
  /** the `viewCache` option of the navigation that created entry `K` */
  N?: ViewCacheRevisit
}

type PreloadEvent = Extract<CacheLifecycleEvent, { type: 'preload' }>

type ViewCacheRouter = AnyRouter & {
  /** the router's view cache registry, set on the base router */
  _a?: Registry
  /** the owning slot, set only on a slot's lens */
  _s?: Slot
}

let seq = 0

const createLane = (
  location: ParsedLocation,
  matches: Array<AnyRouteMatch>,
): Lane => ({
  status: 'idle',
  isLoading: false,
  location,
  resolvedLocation: location,
  matches,
  ids: matches.map((match) => match.routeId),
})

/** Resolves a route's `viewCache` option for `match`, `true` to `{}`. */
function opt(
  registry: Registry,
  match: AnyRouteMatch,
): RouteViewCache | false | undefined {
  let option = registry.r.routesById[match.routeId].options.viewCache
  if (typeof option === 'function') {
    option = option(match)
  }
  return option === true ? {} : option
}

/**
 * `option` is the result of `opt()`, resolved once per match by callers that
 * also read its other keys. `fallback` is a scoped
 * `<ViewCacheOutlet defaultViewCache>`.
 */
function eligible(
  registry: Registry,
  option: RouteViewCache | false | undefined,
  fallback?: boolean,
) {
  return (option ?? fallback ?? registry.o?.defaultViewCache) !== false
}

/**
 * Finds the view `node`'s outlet reveals for `match`: the one shown at the
 * history entry `key` that a traversal returns to, else the visible one, else
 * the most recently hidden visited one unless revisiting `'fresh'`, else a
 * prerender.
 * `nav` is the navigation's own `viewCache` option.
 */
function pick(
  registry: Registry,
  node: Node,
  match: AnyRouteMatch,
  key: unknown,
  nav?: ViewCacheRevisit | false,
): Slot | undefined {
  let tied: Slot | undefined
  let last: Slot | undefined
  let pre: Slot | undefined
  for (const slot of registry.l) {
    if (slot.o === node && slot.k === match.id) {
      if (slot.h.has(key)) {
        tied = slot
      } else if (slot.match!.preload) {
        pre = slot
      } else {
        last = slot
      }
    }
  }
  const active = node.A
  if (tied || (active?.k === match.id && !active.L)) {
    return tied || active
  }
  return last &&
    (nav ||
      (opt(registry, match) || {}).revisit ||
      node.R ||
      registry.o?.revisit) !== 'fresh'
    ? last
    : pre
}

/**
 * A node-scoped read of a store. While the node is dormant it returns the
 * pinned lane (when `pick` is given) and parks every listener React
 * disconnects, so reveal or wake can replay them.
 */
function view<T>(
  node: Node,
  source: Source<T>,
  pick?: (lane: Lane) => T,
): Source<T> {
  return {
    get: () => (node.L && pick ? pick(node.L) : source.get()),
    subscribe: (listener) => {
      const subscription = source.subscribe(listener)
      return {
        unsubscribe: () => {
          subscription.unsubscribe()
          if (node.L) {
            ;(node.d ??= []).push(listener)
          }
        },
      }
    },
  }
}

const sync = (node: Node) => {
  node.a?.set(++seq)
  if (node.L) {
    if ((node as Slot).match?.preload) {
      // A prerender never subscribed, so re-lens it and wake its owner up to
      // the nearest subscribed outlet.
      ;(node as Slot).lens = Object.create((node as Slot).lens)
      ;(node as Slot).b = undefined
      sync((node as Slot).o!)
    } else {
      // A dormant owner's outlet listener is parked: wake it so its hidden tree
      // updates without consuming replay.
      node.d?.forEach((listener) => listener())
    }
  }
}

/**
 * Creates a slot in `owner`'s outlet. An `active` slot renders visible in its
 * hidden owner, so the hidden tree commits as one unit.
 */
function createSlot(router: AnyRouter, owner: Node, match: AnyRouteMatch) {
  const slot = {
    c: [],
    k: match.id,
    h: new Set(),
    n: ++seq,
    r: match.routeId,
    o: owner,
  } as unknown as Slot
  const stores = router.stores
  // Wrap every reactive store on `router.stores`; non-reactive fields
  // (`byRoute`, `setMatches`) are inherited.
  const lensStores = Object.create(stores)
  for (const key in stores) {
    const store = (stores as any)[key]
    if (store?.subscribe) {
      lensStores[key] = view<unknown>(
        slot,
        store,
        (lane) => (lane as any)[key] ?? lane,
      )
    }
  }
  const matchStores: Record<string, Source<unknown>> = {}
  lensStores.getMatchStore = (id: string) =>
    (matchStores[id] ??= view(
      slot,
      stores.getMatchStore(id),
      (lane) => lane.matches[lane.ids.indexOf(id)],
    ))
  lensStores._linkScopes = {}
  slot.lens = Object.assign(Object.create(router), {
    stores: lensStores,
    _s: slot,
    // An error caught by a route boundary leaves the match a success, so block
    // the slot from caching the UI that threw.
    _onRenderError: () => {
      slot.e = 2
    },
  })
  owner.c.push(slot)
  return slot
}

function dispose(slot: Slot) {
  slot.o = slot.L = undefined
  slot.lens._a!.l.delete(slot)
  slot.c.forEach(dispose)
}

function remove(slot: Slot) {
  const owner = slot.o
  if (owner) {
    // React bug react/react#37965: deleting a hidden `<Activity>` tree that
    // never committed crashes once its suspended data resolves, so a slot
    // that has not committed, like a prerender or a revealed one that is
    // still suspended, is doomed (`g`): it stays rendered, hidden on its
    // lane, and is removed right after its first commit.
    // TODO: remove this deferral once the minimum React version includes
    // https://github.com/react/react/pull/37965 (merged after 19.3.1). That
    // removes, mechanically:
    // - this branch, so `remove` always disposes;
    // - the `w` and `g` slot fields;
    // - the `!child.g` check in `mountInLane`;
    // - pinning failing slots in `publish`'s departing loop, so it pins only
    //   the slots it keeps;
    // - the `useInsertionEffect` in `SlotBody` (keep its layout effect).
    if (!slot.w) {
      slot.lens._a!.l.delete(slot)
      slot.g = true
    } else {
      dispose(slot)
      owner.c = owner.c.filter((child) => child !== slot)
      sync(owner)
    }
  }
}

function evictHidden(registry: Registry) {
  // Newest first. Only the top of each hidden tree is an entry; its
  // descendants go with it.
  const slots = [...registry.l].filter((slot) => !slot.o!.L).reverse()
  const policy = registry.o!.evict
  const evicted =
    policy && slots[0] && new Set(policy(slots.map((slot) => slot.match!)))
  let visited = 5
  let preloaded = 2
  for (const slot of slots) {
    if (
      evicted
        ? evicted.delete(slot.match!)
        : (slot.match!.preload ? --preloaded : --visited) < 0
    ) {
      remove(slot)
    }
  }
  if (process.env.NODE_ENV !== 'production' && evicted) {
    evicted.forEach((match) =>
      console.warn(`evict returned "${match.id}", a match it was not given.`),
    )
  }
}

/**
 * Returns the history entry a traversal returns to, else `false` and the
 * `viewCache` option of the navigation that created the entry. The option is
 * taken on the entry's first commit, so commits at an older entry, like a
 * revalidation while a blocker waits, neither use nor drop it.
 */
function entry(registry: Registry): [unknown, ViewCacheRevisit?] {
  const router = registry.r
  const location = router.stores.location.get()
  const key = location.state.__TSR_key
  // A masked location keeps the history entry's state on `maskedLocation`.
  const index = (location.maskedLocation ?? location).state.__TSR_index
  // `_scroll.h` is `false` for traversals until the commit renders.
  const traversal = router._scroll.h === false
  if (key !== registry.K) {
    if (!traversal && index === registry.I) {
      // A replaced entry can't be returned to, and only the visible views
      // were shown at it.
      for (let slot = registry.A; slot; slot = slot.A) {
        slot.h.delete(registry.K)
      }
    }
    registry.K = key
    registry.I = index
    registry.N = traversal ? undefined : router._nav?.viewCache
    router._nav = undefined
  }
  return traversal ? [key] : [false, registry.N]
}

/**
 * Presents `next`: walks its matches down the router-wide view cache outlets,
 * revealing or creating their slots, then pins or drops departing slots.
 */
function publish(registry: Registry, next: Array<AnyRouteMatch>) {
  const router = registry.r
  const stores = router.stores
  const [key, nav] = entry(registry)
  let node: Node = registry
  // First departing slot on the previously active chain; `false` marks a
  // divergence with no prior child so deeper divergences do not overwrite it.
  let departing: Slot | false | undefined
  for (let i = 1; i <= next.length; i++) {
    const match = next[i]
    let slot: Slot | undefined
    if (match) {
      slot = pick(registry, node, match, key, nav)
      if (slot?.L) {
        if (slot.match!.preload) {
          // A prerender never subscribed, so nothing parked to replay: a
          // new lens identity re-renders its consumers with the fresh matches.
          sync(slot)
        }
        slot.L = undefined
        registry.l.delete(slot)
      } else if (
        slot?.e === 1 &&
        match.status === 'success' &&
        !match.invalid
      ) {
        slot.e = undefined
      }
      slot ??= createSlot(router, node, match)
      slot.h.add(registry.K)
    }
    if (node.A !== slot) {
      // A revealed dormant view's dormant child stays on its own lane.
      departing ??= (!node.A?.L && node.A) || false
      node.A = slot
      sync(node)
    }
    node = slot!
  }
  if (departing) {
    // Pin what the slots presented, never the in-flight location or status.
    const lane = createLane(
      stores.resolvedLocation.get() ?? stores.location.get(),
      stores.matches.get(),
    )
    for (let slot: Slot | undefined = departing; slot; slot = slot.A) {
      const match = stores.getMatchStore(slot.r).get()
      // TODO(react/react#37965): pin only kept slots. A removed slot that
      // never committed stays rendered, hidden on the lane, until it does.
      slot.L = lane
      slot.match = match
      if (
        !slot.y ||
        slot.e ||
        match?.status !== 'success' ||
        match.invalid ||
        !eligible(registry, opt(registry, match))
      ) {
        // Removing a slot disposes its descendants too.
        remove(slot)
        break
      }
      registry.l.add(slot)
    }
  }
  evictHidden(registry)
}

const SlotBody = ({ s: slot }: { s: Slot }) => {
  // TODO(react/react#37965): remove with the deferral in `remove`. Insertion
  // effects run when a hidden tree commits, layout effects only once it is
  // visible.
  React.useInsertionEffect(() => {
    slot.w = true
    if (slot.g) {
      queueMicrotask(() => remove(slot))
    }
  })
  React.useLayoutEffect(() => {
    slot.y = true
  })
  return <Match routeId={slot.r} />
}

function renderServerOutlet(router: ViewCacheRouter, routeId: string) {
  const matches = router.stores.matches.get()
  const index = matches.findIndex((match) => match.routeId === routeId)
  const notFound = matches[index]!._notFound ? matches[index]! : null
  const child = matches[index + 1]
  const body = child && <Match routeId={child.routeId} />
  return (
    <>
      {body
        ? [
            <Activity key={0} mode={notFound ? 'hidden' : 'visible'}>
              {routeId === rootRouteId ? (
                <React.Suspense fallback={renderPending(router)}>
                  {body}
                </React.Suspense>
              ) : (
                body
              )}
            </Activity>,
          ]
        : []}
      {notFound &&
        renderRouteNotFound(router, router.routesById[routeId], notFound.error)}
    </>
  )
}

/**
 * Creates the `outlet` router option that keeps the route UI a navigation
 * leaves mounted in a hidden React `<Activity>` and reveals it with its state,
 * DOM and fresh router values when a navigation returns to it.
 *
 * Requires React 19.3+.
 *
 * @experimental
 */
export function createViewCacheOutlet(
  options: ViewCacheOptions = {},
): React.ComponentType {
  return () => {
    const router: ViewCacheRouter = useRouter()
    const routeId = React.useContext(matchContext)!
    if (isServer ?? router.isServer) {
      return renderServerOutlet(router, routeId)
    }
    const owner = router._s
    let registry = router._a
    if (!registry) {
      // First view cache outlet of this router: create the registry and hook
      // it into the router's lifecycle and hash scrolling.
      registry = router._a = {
        c: [],
        r: router,
        l: new Set<Slot>(),
        o: options,
      }
      router._lifecycle = (event: any) => {
        const { matches, filter } = event
        if (event.location) {
          registry!.o!.prerender?.w(registry, event)
        } else if (matches) {
          publish(registry!, matches)
          // Parked listeners compare snapshots when called: replay those of the
          // revealed slots once the matches publish, which makes TanStack
          // Router's own write a no-op. Only revealed slots have parked any.
          router.stores.setMatches(matches)
          for (let slot = registry!.A; slot; slot = slot.A) {
            slot.d?.forEach((listener) => listener())
            slot.d = undefined
          }
        } else {
          for (const slot of registry!.l) {
            if (!filter || filter(slot.match)) {
              remove(slot)
            }
          }
          for (let slot = registry!.A; slot; slot = slot.A) {
            if (!filter || filter(router.stores.getMatchStore(slot.r).get())) {
              slot.e = event.type === 'clearCache' ? 2 : slot.e || 1
            }
          }
        }
      }
      // Hidden views keep their DOM, so ids can repeat: scroll to the visible one.
      router._scroll.t = (hash) =>
        [...document.querySelectorAll('#' + CSS.escape(hash))].find((element) =>
          element.checkVisibility(),
        )
      publish(registry, router.stores.matches.get())
    } else if (registry.o !== options) {
      // A router-wide outlet presents every level, even when an
      // `<ViewCacheOutlet>` above it rendered first.
      registry.o = options
      registry.m?.(owner, routeId)
    }
    const node: Node = owner ?? registry
    const notFound = useSelector(
      router.stores.getMatchStore(routeId),
      (match) => match?._notFound && match,
    )
    useSelector((node.v ??= view(node, (node.a = createAtom(0)))))

    return (
      <>
        {node.c.map((slot) => (
          <Activity
            key={slot.n}
            mode={!notFound && slot === node.A ? 'visible' : 'hidden'}
          >
            {
              (slot.b ??= (
                <routerContext.Provider value={slot.lens}>
                  {routeId === rootRouteId ? (
                    <React.Suspense fallback={renderPending(slot.lens)}>
                      <SlotBody s={slot} />
                    </React.Suspense>
                  ) : (
                    <SlotBody s={slot} />
                  )}
                </routerContext.Provider>
              ))
            }
          </Activity>
        ))}
        {notFound &&
          renderRouteNotFound(
            router,
            router.routesById[routeId],
            notFound.error,
          )}
      </>
    )
  }
}

/**
 * Renders preloaded routes ahead of navigation in a hidden `<Activity>`,
 * bounded by the outlet's `evict` as `preload` entries. Any route it would
 * mount that is not cached or has `viewCache: { prerender: false }` blocks it.
 * Otherwise a link's or `preloadRoute`'s `prerender` wins over a route's
 * `viewCache: { prerender: true }`, which wins over `mode`: with `'opt-out'`
 * every other preload prerenders, with `'opt-in'` none does.
 *
 * @experimental
 */
export function viewCachePrerender(
  options: { mode?: 'opt-in' | 'opt-out' } = {},
): ViewCachePrerender {
  return { w: prerenderInto, d: options.mode !== 'opt-in' }
}

function prerenderInto(registry: Registry, event: PreloadEvent) {
  const router = registry.r
  const matches = event.matches
  if (
    router.stores.status.get() !== 'idle' ||
    matches.some((match) => match.status !== 'success')
  ) {
    return
  }
  let node: Node = registry
  const tail = matches.slice(1)
  for (
    let existing;
    tail[0] &&
    (existing = pick(registry, node, tail[0], false, event.options.viewCache));
    tail.shift()
  ) {
    node = existing
  }
  if (!tail[0]) {
    return
  }
  // Any route the prerender mounts can veto it; `prerender: true` on one of
  // them opts in when the link or call does not decide.
  let allow = registry.o!.prerender!.d
  for (const match of tail) {
    const option = opt(registry, match)
    if (!eligible(registry, option) || (option && option.prerender) === false) {
      return
    }
    allow ||= (option && option.prerender) === true
  }
  if (!(event.options.prerender ?? allow)) {
    return
  }
  const top = node
  const lane = createLane(event.location, matches)
  // The prerender creates every level below the outlet that presents it,
  // active below the top so a suspended level holds back the top's commit.
  for (const match of tail) {
    const slot = createSlot(router, node, match)
    if (node !== top) {
      node.A = slot
    }
    slot.L = lane
    slot.match = { ...match, preload: true }
    registry.l.add(slot)
    node = slot
  }
  sync(top)
  evictHidden(registry)
}

// Local `<ViewCacheOutlet>` support below is tree-shaken when unused.

function applyEvict(slots: Array<Slot>, policy?: CacheEvictFn) {
  const evicted =
    policy && slots[0] && new Set(policy(slots.map((slot) => slot.match!)))
  let visited = 5
  let preloaded = 2
  for (const slot of slots) {
    if (
      evicted
        ? evicted.delete(slot.match!)
        : (slot.match!.preload ? --preloaded : --visited) < 0
    ) {
      remove(slot)
    }
  }
  if (process.env.NODE_ENV !== 'production' && evicted) {
    evicted.forEach((match) =>
      console.warn(`evict returned "${match.id}", a match it was not given.`),
    )
  }
}

function evictGrouped(registry: Registry) {
  const groups = new Map<CacheEvictFn | undefined, Array<Slot>>()
  for (const slot of [...registry.l].reverse()) {
    if (!slot.o!.L) {
      const policy = slot.o!.p ?? registry.o?.evict
      const group = groups.get(policy)
      if (group) {
        group.push(slot)
      } else {
        groups.set(policy, [slot])
      }
    }
  }
  groups.forEach(applyEvict)
}

function mountInLane(registry: Registry, owner: Slot, routeId: string) {
  const lane = owner.L!
  const match = lane.matches[lane.ids.indexOf(routeId) + 1]
  if (match && !owner.c.some((child) => child.k === match.id && !child.g)) {
    const slot = (owner.A = createSlot(registry.r, owner, match))
    slot.L = lane
    slot.match = { ...match, preload: owner.match!.preload }
    registry.l.add(slot)
  }
}

function publishScoped(registry: Registry, next: Array<AnyRouteMatch>) {
  const router = registry.r
  const stores = router.stores
  const [key, nav] = entry(registry)
  let node: Node = registry
  let departing: Slot | false | undefined
  for (let i = 1; i < next.length; i++) {
    const match = next[i]!
    if (registry.o || node.P === next[i - 1]!.routeId) {
      let slot = pick(registry, node, match, key, nav)
      if (slot) {
        if (slot.e === 1 && match.status === 'success' && !match.invalid) {
          slot.e = undefined
        }
        if (slot.L) {
          if (slot.match!.preload) {
            sync(slot)
          }
          slot.L = undefined
          registry.l.delete(slot)
        }
      } else {
        slot = createSlot(router, node, match)
      }
      slot.h.add(registry.K)
      if (node.A !== slot) {
        departing ??= (!node.A?.L && node.A) || false
        node.A = slot
        sync(node)
      }
      node = slot
    }
  }
  if (node.A) {
    departing ??= !node.A.L && node.A
    node.A = undefined
    sync(node)
  }
  if (departing) {
    const owner = departing.o!
    if (!registry.o && !next.some((match) => match.routeId === owner.P)) {
      owner.c.forEach(dispose)
      owner.c = []
      sync(owner)
    } else {
      const lane = createLane(
        stores.resolvedLocation.get() ?? stores.location.get(),
        stores.matches.get(),
      )
      for (let slot: Slot | undefined = departing; slot; slot = slot.A) {
        const match = stores.getMatchStore(slot.r).get()
        slot.L = lane
        slot.match = match
        if (
          !slot.y ||
          slot.e ||
          match?.status !== 'success' ||
          match.invalid ||
          !eligible(registry, opt(registry, match), slot.o!.D)
        ) {
          remove(slot)
          break
        }
        registry.l.add(slot)
      }
    }
  }
  evictGrouped(registry)
}

function prerenderScoped(registry: Registry, event: PreloadEvent) {
  if (!registry.s) {
    return
  }
  const router = registry.r
  const matches = event.matches
  if (
    router.stores.status.get() !== 'idle' ||
    matches.some((match) => match.status !== 'success')
  ) {
    return
  }
  let node: Node = registry
  let top: Node | undefined
  let lane: Lane | undefined
  for (let i = 1; i < matches.length; i++) {
    const match = matches[i]!
    if (registry.o || node.P === matches[i - 1]!.routeId) {
      if (!lane) {
        const existing = pick(
          registry,
          node,
          match,
          false,
          event.options.viewCache,
        )
        if (existing) {
          node = existing
          continue
        }
        const prerender = node.f ?? registry.o?.prerender
        if (!prerender) {
          return
        }
        let allow = prerender.d
        for (let j = i; j < matches.length; j++) {
          const option = opt(registry, matches[j]!)
          if (
            !eligible(registry, option, j === i ? node.D : undefined) ||
            (option && option.prerender) === false
          ) {
            return
          }
          allow ||= (option && option.prerender) === true
        }
        if (!(event.options.prerender ?? allow)) {
          return
        }
        top = node
        lane = createLane(event.location, matches)
      }
      const slot = createSlot(router, node, match)
      if (node.L === lane) {
        node.A = slot
      }
      slot.L = lane
      slot.match = { ...match, preload: true }
      registry.l.add(slot)
      node = slot
    }
  }
  if (lane) {
    sync(top!)
    evictGrouped(registry)
  }
}

/**
 * An `<Outlet />` that keeps the UI of the child routes it leaves mounted in
 * a hidden React `<Activity>`, for layouts that cache without the router-wide
 * `outlet` option or that need their own options. Each prop overrides the
 * router-wide one for the routes this outlet renders; `prerender={false}`
 * turns prerendering off. Requires React 19.3+.
 *
 * @experimental
 */
export function ViewCacheOutlet(props: ViewCacheOutletProps) {
  const router: ViewCacheRouter = useRouter()
  const routeId = React.useContext(matchContext)!
  if (isServer ?? router.isServer) {
    return renderServerOutlet(router, routeId)
  }
  const owner = router._s
  let registry = router._a
  if (!registry) {
    const created: Registry = {
      c: [],
      r: router,
      l: new Set<Slot>(),
    }
    router._a = registry = created
    router._scroll.t = (hash) =>
      [...document.querySelectorAll('#' + CSS.escape(hash))].find((element) =>
        element.checkVisibility(),
      )
  }
  // Upgrade lifecycle on the base router once so local `<ViewCacheOutlet>`
  // hooks apply even when mounted beneath a router-wide outlet.
  if (!registry.m) {
    const target = registry
    const baseRouter = target.r
    baseRouter._lifecycle = (event) => {
      if (event.type === 'commit') {
        publishScoped(target, event.matches)
        baseRouter.stores.setMatches(event.matches)
        for (let slot = target.A; slot; slot = slot.A) {
          slot.d?.forEach((listener) => listener())
          slot.d = undefined
        }
      } else if (event.type === 'preload') {
        prerenderScoped(target, event)
      } else {
        const filter = event.filter
        for (const slot of target.l) {
          if (!filter || filter(slot.match)) {
            remove(slot)
          }
        }
        for (let slot = target.A; slot; slot = slot.A) {
          if (
            !filter ||
            filter(baseRouter.stores.getMatchStore(slot.r).get())
          ) {
            slot.e = event.type === 'clearCache' ? 2 : slot.e || 1
          }
        }
      }
    }
    target.m = (slot, id) => {
      if (slot?.L) {
        mountInLane(target, slot, id)
      } else {
        publishScoped(target, baseRouter.stores.matches.get())
      }
    }
  }
  const node: Node = owner ?? registry
  if (node.P !== routeId) {
    node.P = routeId
    registry.m!(owner, routeId)
  }
  node.p = props.evict
  node.R = props.revisit
  node.D = props.defaultViewCache
  node.f = props.prerender
  registry.s ||= props.prerender || registry.o?.prerender

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const notFound = useSelector(
    router.stores.getMatchStore(routeId),
    (match) => match?._notFound && match,
  )
  // eslint-disable-next-line react-hooks/rules-of-hooks
  useSelector((node.v ??= view(node, (node.a = createAtom(0)))))

  return (
    <>
      {node.c.map((slot) => {
        if (!slot.b) {
          const body = <SlotBody s={slot} />
          slot.b = (
            <routerContext.Provider value={slot.lens}>
              {routeId === rootRouteId ? (
                <React.Suspense fallback={renderPending(slot.lens)}>
                  {body}
                </React.Suspense>
              ) : (
                body
              )}
            </routerContext.Provider>
          )
        }
        return (
          <Activity
            key={slot.n}
            mode={!notFound && slot === node.A ? 'visible' : 'hidden'}
          >
            {slot.b}
          </Activity>
        )
      })}
      {notFound &&
        renderRouteNotFound(router, router.routesById[routeId], notFound.error)}
    </>
  )
}
