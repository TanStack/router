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
  RouterState,
} from '@tanstack/router-core'

declare module '@tanstack/router-core' {
  interface UpdatableRouteOptionsMatchExtensions<TMatch> {
    /**
     * Whether `@tanstack/react-router/activity` keeps this route's UI mounted
     * in a hidden `<Activity>` after navigating away. `restore` overrides the
     * outlet's `restore`. `prerender: false` never prerenders the route and
     * `prerender: true` prerenders it when the link or call does not decide.
     */
    activity?:
      | boolean
      | ((match: TMatch) => boolean)
      | { restore?: ActivityRestore; prerender?: boolean }
  }
}

/** `'traverse'` reveals cached UI only for back/forward/go navigations. */
export type ActivityRestore = 'always' | 'traverse'

/** Speculative hidden rendering of preloaded routes, see `activityPrerender`. */
export interface ActivityPrerender {
  /** @internal renders a preload into the outlet that would present it */
  w: (registry: any, event: any) => void
  /** @internal `activityPrerender`'s `default` */
  d: boolean
}

export interface ActivityOutletOptions {
  /**
   * Bounds the hidden route trees. Receives each tree's top match, newest
   * first, with `preload` marking prerendered trees.
   *
   * @default retainByCount({ maxVisited: 5, maxPreloaded: 2 })
   */
  retention?: CacheEvictFn
  /** @default 'always' */
  restore?: ActivityRestore
  /**
   * Whether routes without an `activity` option keep their UI.
   *
   * @default true
   */
  defaultActivity?: boolean
  /** Prerenders preloaded routes hidden, created by `activityPrerender`. */
  prerender?: ActivityPrerender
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

/** The registry or a slot: owns at most one child activity outlet. */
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
  /** the child outlet's own `retention` */
  p?: CacheEvictFn
  /** the child outlet's own `prerender` */
  f?: ActivityPrerender | false
  /** dormant: the lane a slot is pinned to, never set on the registry */
  L?: Lane
  /** listeners React disconnected while dormant (only on slots) */
  d?: Array<Listener>
}

type Slot = Node & {
  d: Array<Listener>
  /** id of its match: one view per cached match, like the data cache */
  k: string
  /** React key: a re-created slot never reuses an evicted fiber */
  n: number
  /** route id */
  r: string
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
  lens: ActivityRouter
  /** while dormant: the top match of the hidden tree, `preload` marking a prerender */
  match?: AnyRouteMatch
}

type Registry = Node & {
  r: AnyRouter
  /** the router-wide outlet's options, `undefined` without one */
  o?: ActivityOutletOptions
  /** dormant slots, least recently hidden first */
  l: Set<Slot>
  /** a prerender of some outlet, used only when `<ActivityOutlet>` is mounted */
  s?: ActivityPrerender
  /** local `<ActivityOutlet>` mount hook, set only when `<ActivityOutlet>` is used */
  m?: (owner: Slot | undefined, routeId: string) => void
}

type PreloadEvent = Extract<CacheLifecycleEvent, { type: 'preload' }>

type ActivityRouter = AnyRouter & {
  /** the router's activity registry, set on the base router */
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

function eligible(registry: Registry, match: AnyRouteMatch) {
  const activity =
    registry.r.routesById[match.routeId].options.activity ??
    registry.o?.defaultActivity
  return typeof activity === 'function' ? activity(match) : activity !== false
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
            node.d!.push(listener)
          }
        },
      }
    },
  }
}

const sync = (node: Node) => {
  node.a?.set(++seq)
  if (node.L) {
    // A dormant owner's outlet listener is parked: wake it so its hidden tree
    // updates without consuming replay.
    node.d!.forEach((listener) => listener())
  }
}

/**
 * Creates a slot in `owner`'s outlet. An `active` slot renders visible in its
 * hidden owner, so the hidden tree commits as one unit.
 */
function createSlot(registry: Registry, owner: Node, match: AnyRouteMatch) {
  const slot = {
    c: [],
    d: [],
    k: match.id,
    n: ++seq,
    r: match.routeId,
    o: owner,
  } as unknown as Slot
  const router = registry.r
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
    // - the `!child.g` check when matching children;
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

function evict(registry: Registry) {
  // Newest first. Only the top of each hidden tree is an entry; its
  // descendants go with it.
  const slots = [...registry.l].filter((slot) => !slot.o!.L).reverse()
  let visited = 0
  let preloaded = 0
  const evicted = new Set(
    slots[0] &&
      (
        registry.o!.retention ??
        ((matches) =>
          matches.filter((match) =>
            match.preload ? ++preloaded > 2 : ++visited > 5,
          ))
      )(slots.map((slot) => slot.match!)),
  )
  for (const slot of slots) {
    if (evicted.has(slot.match!)) {
      remove(slot)
    }
  }
}

/**
 * Presents `next`: walks its matches down the router-wide activity outlets,
 * revealing or creating their slots, then pins or drops departing slots.
 */
function publish(registry: Registry, next: Array<AnyRouteMatch>) {
  const router = registry.r
  const stores = router.stores
  // `_scroll.h` is `false` for traversals until the commit renders.
  const traverseKey =
    router._scroll.h === false && stores.location.get().state.__TSR_key
  let node: Node = registry
  // First departing slot on the previously active chain; `false` marks a
  // divergence with no prior child so deeper divergences do not overwrite it.
  let departing: Slot | false | undefined
  for (let i = 1; i <= next.length; i++) {
    const match = next[i]
    let slot: Slot | undefined
    if (match) {
      // TODO(react/react#37965): drop `!child.g` with the deferral in `remove`.
      slot = node.c.find((child) => child.k === match.id && !child.g)
      if (slot?.L) {
        if (slot.match!.preload) {
          // A prerender never subscribed, so nothing parked to replay: a
          // new lens identity re-renders its consumers with the fresh matches.
          slot.lens = Object.create(slot.lens)
          slot.b = undefined
        } else if (
          slot.L.location.state.__TSR_key !== traverseKey &&
          (router.routesById[match.routeId].options.activity?.restore ??
            registry.o!.restore) === 'traverse'
        ) {
          // 'traverse' restores a view only on back/forward to the history
          // entry it was hidden at.
          remove(slot)
          slot = undefined
        }
        if (slot) {
          slot.L = slot.match = undefined
          registry.l.delete(slot)
        }
      } else if (
        slot?.e === 1 &&
        match.status === 'success' &&
        !match.invalid
      ) {
        slot.e = undefined
      }
      slot ??= createSlot(registry, node, match)
    }
    if (node.A !== slot) {
      departing ??= node.A || false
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
        !eligible(registry, match)
      ) {
        // Removing a slot disposes its descendants too.
        remove(slot)
        break
      }
      registry.l.add(slot)
    }
  }
  evict(registry)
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
  }, [slot])
  React.useLayoutEffect(() => {
    slot.y = true
  }, [slot])
  return <Match routeId={slot.r} />
}

function renderServerOutlet(router: ActivityRouter, routeId: string) {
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
export function createActivityOutlet(
  options: ActivityOutletOptions = {},
): React.ComponentType {
  return () => {
    const router: ActivityRouter = useRouter()
    const routeId = React.useContext(matchContext)!
    if (isServer ?? router.isServer) {
      return renderServerOutlet(router, routeId)
    }
    const owner = router._s
    let registry = router._a
    if (!registry) {
      // First activity outlet of this router: create the registry and hook
      // it into the router's lifecycle and hash scrolling.
      registry = router._a = {
        c: [],
        r: router,
        l: new Set<Slot>(),
        o: options,
      }
      router._lifecycle = (event: any) => {
        if (event.location) {
          registry!.o!.prerender?.w(registry, event)
        } else if (event.matches) {
          publish(registry!, event.matches)
          // Parked listeners compare snapshots when called: replay those of the
          // revealed slots once the matches publish, which makes TanStack
          // Router's own write a no-op. Only revealed slots have parked any.
          router.stores.setMatches(event.matches)
          for (let slot = registry!.A; slot; slot = slot.A) {
            slot.d.forEach((listener) => listener())
            slot.d = []
          }
        } else {
          const filter = event.filter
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
      // `<ActivityOutlet>` above it rendered first.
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
 * bounded by the outlet's `retention` as `preloaded` entries. Any route it
 * would mount with `activity: false` or `activity: { prerender: false }`
 * blocks it. Otherwise a link's or `preloadRoute`'s `prerender` wins over a
 * route's `activity: { prerender: true }`, which wins over `default`.
 *
 * @experimental
 */
export function activityPrerender(
  options: { default?: boolean } = {},
): ActivityPrerender {
  return { w: prerenderInto, d: options.default !== false }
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
    (existing = node.c.find((child) => child.k === tail[0]!.id && !child.g));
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
    const routePrerender =
      router.routesById[match.routeId].options.activity?.prerender
    if (!eligible(registry, match) || routePrerender === false) {
      return
    }
    allow ||= routePrerender
  }
  if (!(event.options.prerender ?? allow)) {
    return
  }
  const lane = createLane(event.location, matches)
  // The prerender creates every level below the outlet that presents it,
  // active below the top so a suspended level holds back the top's commit.
  for (const match of tail) {
    const slot = createSlot(registry, node, match)
    if (node.L === lane) {
      node.A = slot
    }
    slot.L = lane
    slot.match = { ...match, preload: true }
    registry.l.add(slot)
    sync(node)
    node = slot
  }
  evict(registry)
}

// Local `<ActivityOutlet>` support below is tree-shaken when unused.

const opt = (registry: Registry, match: AnyRouteMatch) =>
  registry.r.routesById[match.routeId].options.activity

const childOf = (node: Node, match: AnyRouteMatch) =>
  node.c.find((child) => child.k === match.id && !child.g)

const defaultRetention: CacheEvictFn = (matches) => {
  let visited = 0
  let preloaded = 0
  return matches.filter((match) =>
    match.preload ? ++preloaded > 2 : ++visited > 5,
  )
}

function evictGrouped(registry: Registry) {
  const groups = new Map<CacheEvictFn, Array<Slot>>()
  for (const slot of [...registry.l].reverse()) {
    if (!slot.o!.L) {
      const policy = slot.o!.p ?? registry.o?.retention ?? defaultRetention
      const group = groups.get(policy)
      if (group) {
        group.push(slot)
      } else {
        groups.set(policy, [slot])
      }
    }
  }
  groups.forEach((slots, policy) => {
    const evicted = new Set(policy(slots.map((slot) => slot.match!)))
    for (const slot of slots) {
      if (evicted.has(slot.match!)) {
        remove(slot)
      }
    }
  })
}

function mountInLane(registry: Registry, owner: Slot, routeId: string) {
  const lane = owner.L!
  const match = lane.matches[lane.ids.indexOf(routeId) + 1]
  if (match && !childOf(owner, match)) {
    const slot = (owner.A = createSlot(registry, owner, match))
    slot.L = lane
    slot.match = { ...match, preload: owner.match!.preload }
    registry.l.add(slot)
    sync(owner)
  }
}

function publishScoped(registry: Registry, next: Array<AnyRouteMatch>) {
  const router = registry.r
  const stores = router.stores
  const traverseKey =
    router._scroll.h === false && stores.location.get().state.__TSR_key
  let node: Node = registry
  let departing: Slot | false | undefined
  for (let i = 1; i < next.length; i++) {
    const match = next[i]!
    if (registry.o || node.P === next[i - 1]!.routeId) {
      let slot = childOf(node, match)
      if (
        slot?.L &&
        !slot.match!.preload &&
        slot.L.location.state.__TSR_key !== traverseKey &&
        (opt(registry, match)?.restore ?? registry.o?.restore) === 'traverse'
      ) {
        remove(slot)
        slot = undefined
      }
      if (slot) {
        if (slot.e === 1 && match.status === 'success' && !match.invalid) {
          slot.e = undefined
        }
        if (slot.L) {
          if (slot.match!.preload) {
            slot.lens = Object.create(slot.lens)
            slot.b = undefined
          }
          slot.L = slot.match = undefined
          registry.l.delete(slot)
        }
      } else {
        slot = createSlot(registry, node, match)
      }
      if (node.A !== slot) {
        departing ??= node.A || false
        node.A = slot
        sync(node)
      }
      node = slot
    }
  }
  if (node.A) {
    departing ??= node.A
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
          !eligible(registry, match)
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
  let lane: Lane | undefined
  for (let i = 1; i < matches.length; i++) {
    const match = matches[i]!
    if (registry.o || node.P === matches[i - 1]!.routeId) {
      if (!lane) {
        const existing = childOf(node, match)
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
          const mounted = matches[j]!
          const routePrerender = opt(registry, mounted)?.prerender
          if (!eligible(registry, mounted) || routePrerender === false) {
            return
          }
          allow ||= routePrerender === true
        }
        if (!(event.options.prerender ?? allow)) {
          return
        }
        lane = createLane(event.location, matches)
      }
      const slot = createSlot(registry, node, match)
      if (node.L === lane) {
        node.A = slot
      }
      slot.L = lane
      slot.match = { ...match, preload: true }
      registry.l.add(slot)
      sync(node)
      node = slot
    }
  }
  if (lane) {
    evictGrouped(registry)
  }
}

/**
 * An `<Outlet />` that keeps the UI of the child routes it leaves mounted in
 * a hidden React `<Activity>`, for layouts that cache without the router-wide
 * `outlet` option or that need their own `retention` or `prerender`. Its
 * `prerender` overrides the router-wide one, `false` turns it off. Requires
 * React 19.3+.
 *
 * @experimental
 */
export function ActivityOutlet(props: {
  retention?: CacheEvictFn
  prerender?: ActivityPrerender | false
}) {
  const router: ActivityRouter = useRouter()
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
  // Upgrade lifecycle on the base router once so local `<ActivityOutlet>`
  // hooks apply even when mounted beneath a router-wide outlet.
  if (!registry.m) {
    const target = registry
    const baseRouter = target.r
    baseRouter._lifecycle = (event) => {
      if (event.type === 'commit') {
        publishScoped(target, event.matches)
        baseRouter.stores.setMatches(event.matches)
        for (let slot = target.A; slot; slot = slot.A) {
          slot.d.forEach((listener) => listener())
          slot.d = []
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
  node.p = props.retention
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
