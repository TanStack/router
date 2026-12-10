'use client'

import * as React from 'react'
import { Activity } from 'react'
import { createAtom, useSelector } from '@tanstack/react-store'
import { deepEqual, retainByCount, rootRouteId } from '@tanstack/router-core'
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

type Listener = (value: any) => void
type Source<T> = {
  get: () => T
  subscribe: (listener: (value: T) => void) => { unsubscribe: () => void }
}

/** What a hidden slot presents. Shared by every slot hidden together. */
type Lane = {
  l: ParsedLocation
  i: Array<string>
  ms: Array<AnyRouteMatch>
  st?: object
}

type Entries = readonly [Array<Slot>, string | undefined]

type List = {
  /** parent route id of the outlet */
  r: string
  /** owner slot, `undefined` outside every slot */
  o: Slot | undefined
  m: Map<string, Slot>
  a: Atom<Entries>
  /** `a` as the outlet reads it: through its owner's view */
  v: Source<Entries>
  /** membership changed since `a` was written */
  c?: boolean
  p?: CacheEvictFn
  /** an `<ActivityOutlet>`'s own `prerender` */
  f?: ActivityPrerender | false
}

type Slot = {
  /** route id + interpolated path */
  k: string
  /** React key: a re-created slot never reuses an evicted fiber */
  n: number
  r: string
  q: List
  o: Slot | undefined
  R: Registry
  /** dormant: pinned to `L` and parking the listeners React disconnects */
  z?: boolean
  /** disposed */
  x?: boolean
  /** committed visible */
  y?: boolean
  /** committed (React #37965) */
  w?: boolean
  /** doomed: removed after its first commit */
  g?: boolean
  /** blocked from caching: 1 until revalidated, 2 for good */
  e?: number
  L?: Lane
  d: Array<Listener>
  lens: AnyRouter
  /** the slot's rendered subtree, created once */
  b?: React.ReactNode
  /** child lists by parent route id */
  c?: Map<string, List>
  /** while dormant: top match of the hidden tree, `preload` marking a prerender */
  match?: AnyRouteMatch
}

type Registry = {
  r: AnyRouter
  o: ActivityOutletOptions
  /** every outlet is an activity outlet */
  g: boolean
  root: Map<string, List>
  chain: Array<Slot>
  /** dormant slots, least recently hidden (and deepest) first */
  lru: Set<Slot>
  /** revealed slots whose parked listeners replay after the commit */
  rv: Array<Slot>
  p: Atom<number>
  /** a prerender of some `<ActivityOutlet>`, so preloads walk the outlets */
  s?: ActivityPrerender
}

let seq = 0

const keyOf = (match: AnyRouteMatch) => match.routeId + match.pathname

const laneMatch = (lane: Lane, routeId: string) =>
  lane.ms.find((match) => match.routeId === routeId)

function eligible(registry: Registry, match: AnyRouteMatch) {
  const activity = registry.r.routesById[match.routeId].options.activity
  return typeof activity === 'function'
    ? activity(match)
    : (activity ?? registry.o.defaultActivity) !== false
}

function listOf(
  registry: Registry,
  owner: Slot | undefined,
  parentId: string,
  create?: boolean,
): List | undefined {
  const lists = owner ? (owner.c ??= new Map()) : registry.root
  let list = lists.get(parentId)
  if (!list && create) {
    const entries = createAtom<Entries>([[], undefined])
    lists.set(
      parentId,
      (list = {
        r: parentId,
        o: owner,
        m: new Map(),
        a: entries,
        v: owner ? view(owner, entries) : entries,
      }),
    )
  }
  return list
}

/**
 * A slot-scoped read of a router store. While the slot is dormant it returns
 * the pinned lane (when `pick` is given) and parks every listener React
 * disconnects, so the reveal replays them in the reveal render.
 */
function view<T>(
  slot: Slot,
  source: Source<T>,
  pick?: (lane: Lane) => T,
): Source<T> {
  return {
    get: () => (pick && slot.z ? pick(slot.L!) : source.get()),
    subscribe: (listener) => {
      const subscription = source.subscribe(listener)
      return {
        unsubscribe: () => {
          subscription.unsubscribe()
          if (slot.z && !slot.x) {
            slot.d.push(listener)
          }
        },
      }
    },
  }
}

function createSlot(
  registry: Registry,
  list: List,
  match: AnyRouteMatch,
  owner: Slot | undefined,
): Slot {
  const router = registry.r
  const stores = router.stores
  const slot = {
    k: keyOf(match),
    n: ++seq,
    r: match.routeId,
    q: list,
    o: owner,
    R: registry,
    d: [],
  } as unknown as Slot
  const matchStores: Record<string, Source<any>> = {}
  let baseOptions: unknown, lensOptions: unknown
  slot.lens = Object.create(router, {
    stores: {
      // Unscoped stores (`byRoute`, `setMatches`) are inherited.
      value: Object.assign(Object.create(stores), {
        $: slot,
        status: view(slot, stores.status, () => 'idle'),
        location: view(slot, stores.location, (lane) => lane.l),
        resolvedLocation: view(slot, stores.resolvedLocation, (lane) => lane.l),
        ids: view(slot, stores.ids, (lane) => lane.i),
        matches: view(slot, stores.matches, (lane) => lane.ms),
        __store: view(
          slot,
          stores.__store,
          (lane) =>
            (lane.st ??= {
              status: 'idle',
              isLoading: false,
              matches: lane.ms,
              location: lane.l,
              resolvedLocation: lane.l,
            }),
        ),
        getMatchStore: (id: string) =>
          (matchStores[id] ??= view(slot, stores.getMatchStore(id), (lane) =>
            laneMatch(lane, id),
          )),
        _linkScopes: {},
      }),
    },
    // Render errors caught by a route boundary leave the match a success.
    // `router.update()` replaces `router.options`, so derive from the latest.
    options: {
      get: () =>
        baseOptions === router.options
          ? lensOptions
          : (lensOptions = Object.create((baseOptions = router.options), {
              defaultOnCatch: {
                value: (error: Error, info: React.ErrorInfo) => {
                  slot.e = 2
                  router.options.defaultOnCatch?.(error, info)
                },
              },
            })),
    },
  })
  list.m.set(slot.k, slot)
  list.c = true
  return slot
}

function sync(list: List, active: string | undefined) {
  if (list.c || list.a.get()[1] !== active) {
    list.c = false
    list.a.set([[...list.m.values()], active])
  }
}

function pin(registry: Registry, slot: Slot, lane: Lane, preload = false) {
  slot.z = true
  slot.L = lane
  slot.match = { ...laneMatch(lane, slot.r)!, preload }
  registry.lru.delete(slot)
  registry.lru.add(slot)
}

/** Lets a dormant slot's outlets re-render hidden without consuming replay. */
const wake = (slot: Slot | undefined) =>
  slot?.z && slot.d.forEach((listener) => listener(undefined))

function dispose(registry: Registry, slot: Slot) {
  slot.x = true
  slot.d = []
  slot.L = undefined
  registry.lru.delete(slot)
  slot.c?.forEach((list) => list.m.forEach((child) => dispose(registry, child)))
}

function remove(registry: Registry, slot: Slot) {
  if (slot.x) {
    return
  }
  registry.lru.delete(slot)
  // React #37965: an uncommitted hidden tree must commit before it unmounts.
  if (slot.match?.preload && !slot.w) {
    slot.g = true
    return
  }
  const list = slot.q
  list.m.delete(slot.k)
  list.c = true
  dispose(registry, slot)
  sync(list, list.a.get()[1])
  // A dormant owner's outlet listener is parked: wake it so its hidden tree
  // drops the slot.
  wake(slot.o)
}

function evict(registry: Registry) {
  const groups = new Map<CacheEvictFn, Map<AnyRouteMatch, Slot>>()
  registry.lru.forEach((slot) => {
    // Only the top of each hidden tree is an entry; its descendants go with it.
    if (!slot.o?.z) {
      const policy = slot.q.p ?? registry.o.retention ?? defaultRetention
      groups.set(
        policy,
        (groups.get(policy) ?? new Map()).set(slot.match!, slot),
      )
    }
  })
  groups.forEach((slots, policy) => {
    // Newest first.
    for (const match of policy([...slots.keys()].reverse())) {
      const slot = slots.get(match)
      if (slot) {
        remove(registry, slot)
      }
    }
  })
}

const fresh = (rendered: Array<AnyRouteMatch>, next: Array<AnyRouteMatch>) =>
  rendered.length === next.length &&
  rendered.every(
    (match, index) =>
      match.id === next[index]!.id &&
      match.loaderData === next[index]!.loaderData,
  ) &&
  deepEqual(
    rendered[rendered.length - 1]!.search,
    next[next.length - 1]!.search,
  )

const defaultRetention = /* @__PURE__ */ retainByCount({
  maxVisited: 5,
  maxPreloaded: 2,
})

function publish(registry: Registry, next: Array<AnyRouteMatch>) {
  const stores = registry.r.stores
  // `_scroll.h` is `false` for traversals until the commit renders.
  const traverse = registry.r._scroll.h === false
  const prev = registry.chain
  const chain: Array<Slot> = []
  let owner: Slot | undefined
  for (let i = 1; i < next.length; i++) {
    const match = next[i]!
    const list = listOf(registry, owner, next[i - 1]!.routeId, registry.g)
    if (list) {
      let slot = list.m.get(keyOf(match))
      if (
        slot?.z &&
        (slot.match!.preload
          ? // A prerender never subscribed, so it can only show what it rendered.
            !fresh(slot.L!.ms, next)
          : !traverse &&
            (registry.r.routesById[match.routeId].options.activity?.restore ??
              registry.o.restore) === 'traverse')
      ) {
        remove(registry, slot)
        slot = undefined
      }
      if (slot) {
        slot.g = false
        if (slot.e === 1 && match.status === 'success' && !match.invalid) {
          slot.e = 0
        }
      }
      chain.push((owner = slot ?? createSlot(registry, list, match, owner)))
    }
  }

  let lane: Lane | undefined
  for (let i = prev.length - 1; i >= 0; i--) {
    const slot = prev[i]!
    const list = slot.q
    if (!slot.x && !chain.includes(slot)) {
      if (
        !next.some((match) => match.routeId === list.r) &&
        (!list.o || chain.includes(list.o))
      ) {
        // The outlet itself unmounts.
        ;(list.o?.c ?? registry.root).delete(list.r)
        list.m.forEach((sibling) => remove(registry, sibling))
        continue
      }
      // Pin what the slot presented, never the in-flight location or status.
      lane ??= {
        l: stores.resolvedLocation.get() ?? stores.location.get(),
        i: stores.ids.get(),
        ms: stores.matches.get(),
      }
      const match = laneMatch(lane, slot.r)
      if (
        !slot.y ||
        slot.e ||
        match?.status !== 'success' ||
        match.invalid ||
        !eligible(registry, match)
      ) {
        remove(registry, slot)
      } else {
        pin(registry, slot, lane)
      }
    }
  }

  for (const slot of chain) {
    if (slot.z) {
      slot.z = false
      slot.L = slot.match = undefined
      registry.lru.delete(slot)
      registry.rv.push(slot)
    }
  }
  // Visible lists present the new chain; dormant lists stay put.
  const present = (lists: Map<string, List>) =>
    lists.forEach((list) =>
      sync(list, chain.find((slot) => slot.q === list)?.k),
    )
  present(registry.root)
  chain.forEach((slot) => slot.c && present(slot.c))
  registry.chain = chain
  if (registry.rv.length) {
    registry.p.set((count) => count + 1)
  }
  evict(registry)
}

function handle(registry: Registry, event: CacheLifecycleEvent) {
  if (event.type === 'commit') {
    publish(registry, event.matches)
  } else if (event.type === 'preload') {
    ;(registry.o.prerender || registry.s)?.w(registry, event)
  } else {
    const filter = event.filter ?? (() => true)
    for (const slot of registry.lru) {
      if (filter(slot.match)) {
        remove(registry, slot)
      }
    }
    for (const slot of registry.chain) {
      if (filter(registry.r.stores.byRoute.get(slot.r)?.get())) {
        slot.e = event.type === 'clearCache' ? 2 : slot.e || 1
      }
    }
  }
}

function getRegistry(
  router: AnyRouter,
  options: ActivityOutletOptions,
  routerWide: boolean,
): Registry {
  // Slot lenses inherit it from the router.
  let registry: Registry | undefined = (router as any)._activity
  if (!registry) {
    const created: Registry = (registry = {
      r: router,
      o: options,
      g: routerWide,
      root: new Map(),
      chain: [],
      lru: new Set(),
      rv: [],
      p: createAtom(0),
    })
    ;(router as any)._activity = created
    router._lifecycle = (event) => handle(created, event)
    // Hidden views keep their DOM, so ids can repeat: scroll to the visible one.
    router._scroll.t = (hash) =>
      [...document.querySelectorAll(`[id="${CSS.escape(hash)}"]`)].find(
        (element) => element.checkVisibility(),
      )
    // Dormant-listener replay: runs once the presented matches are published,
    // so React re-renders exactly the consumers whose selection changed while
    // hidden, in the reveal render.
    created.p.subscribe(() => {
      const revealed = created.rv
      created.rv = []
      revealed.forEach((slot) => {
        const parked = slot.d
        slot.d = []
        parked.forEach((listener) => listener(undefined))
      })
    })
  }
  // A router-wide outlet configures the registry, even when an
  // `<ActivityOutlet>` above it rendered first.
  if (routerWide) {
    registry.o = options
    registry.g = true
  }
  return registry
}

const SlotBody = ({ s: slot }: { s: Slot }) => {
  React.useInsertionEffect(() => {
    slot.w = true
    if (slot.g) {
      queueMicrotask(() => slot.g && remove(slot.R, slot))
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

const SlotView = React.memo(function SlotView({
  s: slot,
  on,
}: {
  s: Slot
  on: boolean
}) {
  return (
    <Activity mode={on ? 'visible' : 'hidden'}>
      {
        (slot.b ??= (
          <routerContext.Provider value={slot.lens}>
            {wrap(slot.q.r, slot.lens, <SlotBody s={slot} />)}
          </routerContext.Provider>
        ))
      }
    </Activity>
  )
})

function useActivityOutlet(
  options: ActivityOutletOptions,
  routerWide: boolean,
  retention?: CacheEvictFn,
  prerender?: ActivityPrerender | false,
) {
  const router = useRouter()
  const routeId = React.useContext(matchContext)!

  if (isServer ?? router.isServer) {
    const matches = router.stores.matches.get()
    const index = matches.findIndex((match) => match.routeId === routeId)
    const parent = matches[index]!
    if (parent._notFound) {
      return renderRouteNotFound(
        router,
        router.routesById[routeId],
        parent.error,
      )
    }
    const child = matches[index + 1]
    return child ? (
      <Activity mode="visible">
        {wrap(routeId, router, <Match routeId={child.routeId} />)}
      </Activity>
    ) : null
  }

  const registry = getRegistry(router, options, routerWide)
  const owner: Slot | undefined = (router.stores as any).$
  let list = listOf(registry, owner, routeId)
  if (!list) {
    // First render of this outlet: adopt the child it presents.
    list = listOf(registry, owner, routeId, true)!
    const matches = router.stores.matches.get()
    const child =
      matches[matches.findIndex((match) => match.routeId === routeId) + 1]
    if (child) {
      const slot = createSlot(registry, list, child, owner)
      if (owner?.z) {
        pin(registry, slot, owner.L!, owner.match!.preload)
      } else {
        registry.chain.splice(
          owner ? registry.chain.indexOf(owner) + 1 : 0,
          0,
          slot,
        )
      }
      sync(list, slot.k)
    }
  }
  if (retention) {
    list.p = retention
  }
  if (!routerWide) {
    list.f = prerender
    registry.s ||= prerender || undefined
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const notFound = useSelector(router.stores.getMatchStore(routeId), (match) =>
    match?._notFound ? match : undefined,
  )
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [entries, active] = useSelector(list.v)

  return (
    <>
      {entries.map((slot) => (
        <SlotView key={slot.n} s={slot} on={!notFound && slot.k === active} />
      ))}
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
  return () => useActivityOutlet(options, true)
}

const scopedOptions: ActivityOutletOptions = {}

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
  return useActivityOutlet(
    scopedOptions,
    false,
    props.retention,
    props.prerender,
  )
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

function prerenderInto(
  registry: Registry,
  event: Extract<CacheLifecycleEvent, { type: 'preload' }>,
) {
  const router = registry.r
  const matches = event.matches
  if (
    router.stores.status.get() !== 'idle' ||
    matches.some((match) => match.status !== 'success')
  ) {
    return
  }
  let owner: Slot | undefined
  for (let i = 1; i < matches.length; i++) {
    const match = matches[i]!
    const list = listOf(registry, owner, matches[i - 1]!.routeId, registry.g)
    if (list) {
      const existing = list.m.get(keyOf(match))
      if (existing && !existing.g) {
        owner = existing
        continue
      }
      const prerender = list.f ?? registry.o.prerender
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
      if (event.options.prerender ?? preference ?? prerender.d ?? true) {
        const slot = existing ?? createSlot(registry, list, match, owner)
        slot.g = false
        pin(
          registry,
          slot,
          {
            l: event.location,
            i: matches.map((presented) => presented.routeId),
            ms: matches,
          },
          true,
        )
        sync(list, list.a.get()[1])
        wake(owner)
        evict(registry)
      }
      return
    }
  }
}
