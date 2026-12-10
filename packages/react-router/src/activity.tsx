'use client'

import * as React from 'react'
import { Activity } from 'react'
import { createAtom, useSelector } from '@tanstack/react-store'
import { rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { routerContext } from './routerContext'
import { matchContext } from './matchContext'
import { Match, remountKey, renderPending } from './Match'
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
     * outlet's `restore` and `prerender` the outlet's prerender default.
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
  d?: boolean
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

type Entries = readonly [Array<Slot>, Slot?]

/** The registry or a slot: owns at most one child activity outlet. */
type Node = {
  /** the child outlet's slots */
  c: Array<Slot>
  /** the child outlet's active slot */
  A?: Slot
  /** `[c, A]` as the child outlet renders them */
  a: Atom<Entries>
  /** `a` read through this node's view */
  v: Source<Entries>
  /** the child outlet's parent route id */
  P?: string
  /** the child outlet's own `retention` */
  p?: CacheEvictFn
  /** the child outlet's own `prerender` */
  f?: ActivityPrerender | false
  /** dormant: the lane a slot is pinned to, never set on the registry */
  L?: Lane
  /** listeners React disconnected while dormant */
  d: Array<Listener>
}

type Slot = Node & {
  /** `remountKey` of its match: the route's component identity */
  k?: string
  /** React key: a re-created slot never reuses an evicted fiber */
  n: number
  /** route id */
  r: string
  /** owner: the node whose child outlet presents this slot */
  o: Node
  R: Registry
  /** disposed */
  x?: boolean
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
  /** blocked from caching: until its match is revalidated, or for good */
  e?: 'stale' | 'blocked'
  lens: AnyRouter
  /** while dormant: the top match of the hidden tree, `preload` marking a prerender */
  match?: AnyRouteMatch
}

type Registry = Node & {
  r: AnyRouter
  /** the router-wide outlet's options, `undefined` without one */
  o?: ActivityOutletOptions
  /** dormant slots, least recently hidden first */
  l: Set<Slot>
  /** a prerender of some outlet, so preloads walk the outlets */
  s?: ActivityPrerender
}

type PreloadEvent = Extract<CacheLifecycleEvent, { type: 'preload' }>

let seq = 0

const registries = /* @__PURE__ */ new WeakMap<AnyRouter, Registry>()

/** The slot whose subtree renders, owning the activity outlets in it. */
const slotContext = /* @__PURE__ */ React.createContext<Slot | undefined>(
  undefined,
)

const findMatch = (matches: Array<AnyRouteMatch>, routeId: string) =>
  matches.find((match) => match.routeId === routeId)

// A slot doomed by React bug react/react#37965 may share its key with its
// replacement.
// TODO(react/react#37965): drop the `!child.g` check with the deferral in
// `remove`.
// A view is a route's component instance, as without Activity: params,
// search and loader deps update it in place unless its `remountDeps` change.
const childOf = (router: AnyRouter, node: Node, match: AnyRouteMatch) =>
  node.c.find(
    (child) =>
      child.r === match.routeId &&
      child.k === remountKey(router, match) &&
      !child.g,
  )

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
  const activity = registry.r.routesById[match.routeId].options.activity
  return typeof activity === 'function'
    ? activity(match)
    : (activity ?? registry.o?.defaultActivity) !== false
}

/**
 * A node-scoped read of a store. While the node is dormant it returns the
 * pinned lane (when `pick` is given) and parks every listener React
 * disconnects, so the reveal replays them in the reveal render.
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
            node.d.push(listener)
          }
        },
      }
    },
  }
}

/** Gives the registry or a slot the state of the child outlet it owns. */
function withOutlet<T extends object>(fields: T): T & Node {
  const node = fields as T & Node
  node.c = []
  node.d = []
  node.v = view(node, (node.a = createAtom<Entries>([node.c])))
  return node
}

const sync = (node: Node) => node.a.set([node.c, node.A])

const notify = (node: Node) => node.d.forEach((listener) => listener())

/** Lets a dormant node's outlets re-render hidden without consuming replay. */
const wake = (node: Node) => node.L && notify(node)

/**
 * Creates a slot in `owner`'s outlet. An `active` slot renders visible in its
 * hidden owner, so the hidden tree commits as one unit.
 */
function createSlot(
  owner: Node,
  match: AnyRouteMatch,
  registry: Registry,
  active?: boolean,
) {
  const slot = withOutlet({
    k: remountKey(registry.r, match),
    n: ++seq,
    r: match.routeId,
    o: owner,
    R: registry,
  }) as Slot
  slot.lens = lensOf(slot)
  owner.c = [...owner.c, slot]
  if (active) {
    owner.A = slot
  }
  sync(owner)
  return slot
}

/** The router a slot's subtree reads: the slot's lane while it is dormant. */
function lensOf(slot: Slot): AnyRouter {
  const router = slot.R.r
  const stores = router.stores
  // Unscoped stores (`byRoute`, `setMatches`) are inherited.
  const lensStores = Object.create(stores)
  for (const key of [
    'status',
    'location',
    'resolvedLocation',
    'ids',
    'matches',
  ] as const) {
    lensStores[key] = view<unknown>(slot, stores[key], (lane) => lane[key])
  }
  const matchStores: Record<string, Source<unknown>> = {}
  Object.assign(lensStores, {
    __store: view(slot, stores.__store, (lane) => lane),
    getMatchStore: (id: string) =>
      (matchStores[id] ??= view(slot, stores.getMatchStore(id), (lane) =>
        findMatch(lane.matches, id),
      )),
    _linkScopes: {},
  })
  return Object.create(router, {
    stores: { value: lensStores },
    // An error caught by a route boundary leaves the match a success, so
    // block the slot from caching the UI that threw.
    _onRenderError: {
      value: () => {
        slot.e = 'blocked'
      },
    },
  })
}

function pin(slot: Slot, lane: Lane, preload: boolean) {
  slot.L = lane
  slot.match = { ...findMatch(lane.matches, slot.r)!, preload }
  // Only visible or new slots are pinned, so this is the newest entry.
  slot.R.l.add(slot)
}

function dispose(slot: Slot) {
  slot.x = true
  slot.L = undefined
  slot.R.l.delete(slot)
  slot.c.forEach(dispose)
}

function remove(slot: Slot) {
  if (!slot.x) {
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
    // - the `!child.g` check in `childOf`;
    // - pinning failing slots in `publish`'s departing loop, so it pins only
    //   the slots it keeps;
    // - the `useInsertionEffect` in `SlotBody` (keep its layout effect).
    if (!slot.w) {
      slot.R.l.delete(slot)
      slot.g = true
    } else {
      const owner = slot.o
      dispose(slot)
      owner.c = owner.c.filter((child) => child !== slot)
      sync(owner)
      // A dormant owner's outlet listener is parked: wake it so its hidden
      // tree drops the slot.
      wake(owner)
    }
  }
}

const defaultRetention: CacheEvictFn = (matches) => {
  let visited = 0
  let preloaded = 0
  return matches.filter((match) =>
    match.preload ? ++preloaded > 2 : ++visited > 5,
  )
}

function evict(registry: Registry) {
  const groups = new Map<CacheEvictFn, Array<Slot>>()
  // Newest first. Only the top of each hidden tree is an entry; its
  // descendants go with it.
  for (const slot of [...registry.l].reverse()) {
    if (!slot.o.L) {
      const policy = slot.o.p ?? registry.o?.retention ?? defaultRetention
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

/**
 * Presents `next`: walks its matches down the activity outlets, revealing or
 * creating their slots, then pins or drops the slots the old chain leaves.
 */
function publish(registry: Registry, next: Array<AnyRouteMatch>) {
  const router = registry.r
  const stores = router.stores
  // `_scroll.h` is `false` for traversals until the commit renders.
  const traverse = router._scroll.h === false
  let node: Node = registry
  // Whether `node` is still on the chain that was visible before.
  let onOldChain = true
  let departing: Slot | undefined
  for (let i = 1; i < next.length; i++) {
    const match = next[i]!
    const parentId = next[i - 1]!.routeId
    if (registry.o || node.P === parentId) {
      node.P = parentId
      let slot = childOf(router, node, match)
      // 'traverse' restores a view only on back/forward to the history
      // entry it was hidden at.
      if (
        slot?.L &&
        !slot.match!.preload &&
        (!traverse ||
          slot.L.location.state.__TSR_key !==
            stores.location.get().state.__TSR_key) &&
        (router.routesById[match.routeId].options.activity?.restore ??
          registry.o?.restore) === 'traverse'
      ) {
        remove(slot)
        slot = undefined
      }
      if (slot) {
        if (
          slot.e === 'stale' &&
          match.status === 'success' &&
          !match.invalid
        ) {
          slot.e = undefined
        }
        if (slot.L) {
          if (slot.match!.preload) {
            // A prerender never subscribed, so nothing parked to replay: a
            // new router re-renders its consumers with the fresh matches.
            slot.lens = lensOf(slot)
          }
          slot.L = slot.match = undefined
          registry.l.delete(slot)
        }
      } else {
        slot = createSlot(node, match, registry)
      }
      if (node.A !== slot) {
        if (onOldChain) {
          departing = node.A
          onOldChain = false
        }
        node.A = slot
        sync(node)
      }
      node = slot
    }
  }
  if (onOldChain) {
    departing = node.A
  }
  if (node.A) {
    node.A = undefined
    sync(node)
  }

  if (departing) {
    const owner = departing.o
    if (!next.some((match) => match.routeId === owner.P)) {
      // The outlet itself unmounts, deleting its slots' trees with it.
      owner.c.forEach(dispose)
      owner.c = []
      sync(owner)
    } else {
      // Pin what the slots presented, never the in-flight location or status.
      const lane = createLane(
        stores.resolvedLocation.get() ?? stores.location.get(),
        stores.matches.get(),
      )
      for (let slot: Slot | undefined = departing; slot; slot = slot.A) {
        const match = findMatch(lane.matches, slot.r)
        // TODO(react/react#37965): pin only kept slots. A removed slot that
        // never committed stays rendered, hidden on the lane, until it does.
        pin(slot, lane, false)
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
      }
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

const wrap = (parentId: string, router: AnyRouter, match: React.ReactNode) =>
  parentId === rootRouteId ? (
    <React.Suspense fallback={renderPending(router)}>{match}</React.Suspense>
  ) : (
    match
  )

const SlotView = /* @__PURE__ */ React.memo(function SlotView({
  s: slot,
  on,
  l: lens,
}: {
  s: Slot
  on: boolean
  l: AnyRouter
}) {
  // Rendered once per router, so toggling `on` does not re-render the subtree.
  const body = React.useMemo(
    () => (
      <routerContext.Provider value={lens}>
        <slotContext.Provider value={slot}>
          {wrap(slot.o.P!, lens, <SlotBody s={slot} />)}
        </slotContext.Provider>
      </routerContext.Provider>
    ),
    [slot, lens],
  )
  return <Activity mode={on ? 'visible' : 'hidden'}>{body}</Activity>
})

function useActivityOutlet(
  options?: ActivityOutletOptions,
  retention?: CacheEvictFn,
  prerender?: ActivityPrerender | false,
) {
  const router = useRouter()
  const routeId = React.useContext(matchContext)!

  if (isServer ?? router.isServer) {
    const matches = router.stores.matches.get()
    const index = matches.findIndex((match) => match.routeId === routeId)
    const notFound = matches[index]!._notFound ? matches[index]! : null
    const child = matches[index + 1]
    return renderOutlet(
      router,
      routeId,
      child
        ? [
            <Activity key={0} mode={notFound ? 'hidden' : 'visible'}>
              {wrap(routeId, router, <Match routeId={child.routeId} />)}
            </Activity>,
          ]
        : [],
      notFound,
    )
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const context = React.useContext(slotContext)
  // One registry per router. Inside a slot, `useRouter()` is the slot's lens,
  // so take the registry from the slot; outside, it is the router itself. A
  // nested `<RouterProvider>` inside a slot is outside it for its own router.
  const owner = context?.lens === router ? context : undefined
  let registry = owner ? owner.R : registries.get(router)
  if (!registry) {
    // First activity outlet of this router: create the registry and hook
    // it into the router's lifecycle and hash scrolling.
    const created = withOutlet({ r: router, l: new Set() }) as Registry
    registries.set(router, (registry = created))
    router._lifecycle = (event) => {
      if (event.type === 'commit') {
        publish(created, event.matches)
        // Parked listeners compare snapshots when called: replay those of the
        // revealed slots once the matches publish, which makes TanStack
        // Router's own write a no-op. Only revealed slots have parked any.
        router.stores.setMatches(event.matches)
        for (let slot = created.A; slot; slot = slot.A) {
          notify(slot)
          slot.d = []
        }
      } else if (event.type === 'preload') {
        created.s?.w(created, event)
      } else {
        const filter = event.filter ?? (() => true)
        for (const slot of created.l) {
          if (filter(slot.match)) {
            remove(slot)
          }
        }
        for (let slot = created.A; slot; slot = slot.A) {
          if (filter(findMatch(router.stores.matches.get(), slot.r))) {
            slot.e = event.type === 'clearCache' ? 'blocked' : slot.e || 'stale'
          }
        }
      }
    }
    // Hidden views keep their DOM, so ids can repeat: scroll to the visible one.
    router._scroll.t = (hash) =>
      [...document.querySelectorAll('#' + CSS.escape(hash))].find((element) =>
        element.checkVisibility(),
      )
  }
  const node: Node = owner ?? registry
  // A router-wide outlet presents every level, even when an `<ActivityOutlet>`
  // above it rendered first; an `<ActivityOutlet>` presents its own level.
  if (options ? registry.o !== options : node.P !== routeId) {
    if (options) {
      registry.o = options
    } else {
      node.P = routeId
    }
    if (owner?.L) {
      // An outlet mounting in a hidden tree, like a prerender's nested
      // `<ActivityOutlet>`, presents the next level of the tree's lane.
      const lane = owner.L
      const match = lane.matches[lane.ids.indexOf(routeId) + 1]
      if (match && !childOf(registry.r, node, match)) {
        pin(createSlot(node, match, registry, true), lane, owner.match!.preload)
      }
    } else {
      publish(registry, registry.r.stores.matches.get())
    }
  }
  if (!options) {
    node.p = retention
    node.f = prerender
  }
  registry.s ||= prerender || undefined

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const notFound = useSelector(router.stores.getMatchStore(routeId), (match) =>
    match?._notFound ? match : null,
  )
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [entries, active] = useSelector(node.v)

  return renderOutlet(
    router,
    routeId,
    entries.map((slot) => (
      <SlotView
        key={slot.n}
        s={slot}
        on={!notFound && slot === active}
        l={slot.lens}
      />
    )),
    notFound,
  )
}

/**
 * The outlet's tree on both the server and the client. Hydration needs the
 * same shape, or every `useId()` below the outlet shifts.
 */
const renderOutlet = (
  router: AnyRouter,
  routeId: string,
  slots: Array<React.ReactNode>,
  notFound: AnyRouteMatch | null,
) => (
  <>
    {slots}
    {notFound &&
      renderRouteNotFound(router, router.routesById[routeId], notFound.error)}
  </>
)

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
  return () => useActivityOutlet(options, undefined, options.prerender)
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
  return useActivityOutlet(undefined, props.retention, props.prerender)
}

/**
 * Renders preloaded routes ahead of navigation in a hidden `<Activity>`,
 * bounded by the outlet's `retention` as `preloaded` entries. Across the
 * routes it would mount, any `activity: false` wins over a link's or
 * `preloadRoute`'s `prerender`, which wins over `activity.prerender` (any
 * `false` wins over `true`), which wins over `default`.
 *
 * @experimental
 */
export function activityPrerender(
  options: { default?: boolean } = {},
): ActivityPrerender {
  return { w: prerenderInto, d: options.default }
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
  let lane: Lane | undefined
  for (let i = 1; i < matches.length; i++) {
    const match = matches[i]!
    if (registry.o || node.P === matches[i - 1]!.routeId) {
      if (!lane) {
        const existing = childOf(router, node, match)
        if (existing) {
          node = existing
          continue
        }
        const prerender = node.f ?? registry.o?.prerender
        if (!prerender) {
          return
        }
        // Across every route the prerender mounts: any `false` wins over `true`.
        let preference: boolean | undefined
        for (let j = i; j < matches.length; j++) {
          const mounted = matches[j]!
          if (!eligible(registry, mounted)) {
            return
          }
          const routePreference =
            router.routesById[mounted.routeId].options.activity?.prerender
          preference =
            preference === false || routePreference === undefined
              ? preference
              : routePreference
        }
        if (!(event.options.prerender ?? preference ?? prerender.d ?? true)) {
          return
        }
        lane = createLane(event.location, matches)
      }
      // The prerender creates every level below the outlet that presents it,
      // active below the top so a suspended level holds back the top's commit.
      const slot = createSlot(node, match, registry, node.L === lane)
      pin(slot, lane, true)
      wake(node)
      node = slot
    }
  }
  if (lane) {
    evict(registry)
  }
}
