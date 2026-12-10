'use client'

import * as React from 'react'
import { createAtom, useSelector } from '@tanstack/react-store'
import { deepEqual, retainByCount, rootRouteId } from '@tanstack/router-core'
import { isServer } from '@tanstack/router-core/isServer'
import { useRouter } from './useRouter'
import { routerContext } from './routerContext'
import { matchContext } from './matchContext'
import { Match, Outlet, renderPending } from './Match'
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
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
export type ActivityPrerender = (registry: any, event: any) => void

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
  b?: Map<string, AnyRouteMatch>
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
  /** membership changed since `a` was written */
  c?: boolean
  p?: CacheEvictFn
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
  v: Map<object, Source<any>>
  lens: AnyRouter
  /** child lists by parent route id */
  c?: Map<string, List>
  /** top match of the hidden tree */
  match?: AnyRouteMatch
  preloaded: boolean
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
  nav?: string
  /** revealed slots whose parked listeners replay after the commit */
  rv: Array<Slot>
  p: Atom<number>
}

const Activity = (React as any).Activity as React.ComponentType<{
  mode: 'visible' | 'hidden'
  children: React.ReactNode
}>
const registries = new WeakMap<AnyRouter, Registry>()
let seq = 0

const keyOf = (match: AnyRouteMatch) => match.routeId + match.pathname

const laneMatch = (lane: Lane, routeId: string) =>
  (lane.b ??= new Map(lane.ms.map((match) => [match.routeId, match]))).get(
    routeId,
  )

function eligible(reg: Registry, match: AnyRouteMatch) {
  const activity = reg.r.routesById[match.routeId].options.activity
  return typeof activity === 'function'
    ? activity(match)
    : (activity ?? reg.o.defaultActivity) !== false
}

function listOf(
  reg: Registry,
  owner: Slot | undefined,
  parentId: string,
  create?: boolean,
): List | undefined {
  const lists = owner ? (owner.c ??= new Map()) : reg.root
  let q = lists.get(parentId)
  if (!q && create) {
    lists.set(
      parentId,
      (q = {
        r: parentId,
        o: owner,
        m: new Map(),
        a: createAtom<Entries>([[], undefined]),
      }),
    )
  }
  return q
}

/**
 * A slot-scoped read of a router store. While the slot is dormant it returns
 * the pinned lane (when `pick` is given) and parks every listener React
 * disconnects, so the reveal replays them in the reveal render.
 */
function view<T>(s: Slot, src: Source<T>, pick?: (lane: Lane) => T): Source<T> {
  let v = s.v.get(src)
  if (!v) {
    s.v.set(
      src,
      (v = {
        get: () => (pick && s.z ? pick(s.L!) : src.get()),
        subscribe: (listener) => {
          const sub = src.subscribe(listener)
          return {
            unsubscribe: () => {
              sub.unsubscribe()
              if (s.z && !s.x) {
                s.d.push(listener)
              }
            },
          }
        },
      }),
    )
  }
  return v
}

function createSlot(
  reg: Registry,
  q: List,
  match: AnyRouteMatch,
  o: Slot | undefined,
): Slot {
  const router = reg.r
  const st = router.stores
  const s = {
    k: keyOf(match),
    n: ++seq,
    r: match.routeId,
    q,
    o,
    R: reg,
    d: [],
    v: new Map(),
    preloaded: false,
  } as unknown as Slot
  let base: unknown, opts: unknown
  s.lens = Object.create(router, {
    stores: {
      value: {
        $: s,
        status: view(s, st.status, () => 'idle'),
        location: view(s, st.location, (L) => L.l),
        resolvedLocation: view(s, st.resolvedLocation, (L) => L.l),
        ids: view(s, st.ids, (L) => L.i),
        matches: view(s, st.matches, (L) => L.ms),
        __store: view(
          s,
          st.__store,
          (L) =>
            (L.st ??= {
              status: 'idle',
              isLoading: false,
              matches: L.ms,
              location: L.l,
              resolvedLocation: L.l,
            }),
        ),
        getMatchStore: (id: string) =>
          view(s, st.getMatchStore(id), (L) => laneMatch(L, id)),
        byRoute: st.byRoute,
        setMatches: st.setMatches,
        _linkScopes: {},
      },
    },
    // Render errors caught by a route boundary leave the match a success.
    // `router.update()` replaces `router.options`, so derive from the latest.
    options: {
      get: () =>
        base === router.options
          ? opts
          : (opts = Object.create((base = router.options), {
              defaultOnCatch: {
                value: (...args: [any, any]) => {
                  s.e = 2
                  router.options.defaultOnCatch?.(...args)
                },
              },
            })),
    },
  })
  q.m.set(s.k, s)
  q.c = true
  return s
}

function sync(q: List, active: string | undefined) {
  if (q.c || q.a.get()[1] !== active) {
    q.c = false
    q.a.set([[...q.m.values()], active])
  }
}

function pin(reg: Registry, s: Slot, lane: Lane) {
  s.z = true
  s.L = lane
  s.match = laneMatch(lane, s.r)
  reg.lru.delete(s)
  reg.lru.add(s)
}

/** Lets a dormant slot's outlets re-render hidden without consuming replay. */
const wake = (s: Slot | undefined) =>
  s?.z && s.d.forEach((listener) => listener(undefined))

function dispose(reg: Registry, s: Slot) {
  s.x = true
  s.d = []
  s.L = undefined
  reg.lru.delete(s)
  s.c?.forEach((q) => q.m.forEach((child) => dispose(reg, child)))
}

function remove(reg: Registry, s: Slot) {
  if (s.x) {
    return
  }
  reg.lru.delete(s)
  // React #37965: an uncommitted hidden tree must commit before it unmounts.
  if (s.preloaded && !s.w) {
    s.g = true
    return
  }
  s.q.m.delete(s.k)
  s.q.c = true
  dispose(reg, s)
  sync(s.q, s.q.a.get()[1])
  // A dormant owner's outlet listener is parked: wake it so its hidden tree
  // drops the slot.
  wake(s.o)
}

function evict(reg: Registry) {
  const groups = new Map<CacheEvictFn, Map<AnyRouteMatch, Slot>>()
  ;[...reg.lru].reverse().forEach((s) => {
    // Only the top of each hidden tree is an entry; its descendants go with it.
    if (!s.o?.z) {
      const policy = s.q.p ?? reg.o.retention ?? defaultRetention
      const slots = groups.get(policy) ?? new Map()
      groups.set(policy, slots)
      // A prerender may reuse visited data, so the slot decides `preload`.
      slots.set({ ...s.match!, preload: s.preloaded }, s)
    }
  })
  groups.forEach((slots, policy) => {
    for (const match of policy([...slots.keys()])) {
      const s = slots.get(match)
      if (s) {
        remove(reg, s)
      }
    }
  })
}

const fresh = (ms: Array<AnyRouteMatch>, next: Array<AnyRouteMatch>) =>
  ms.length === next.length &&
  ms.every(
    (m, i) => m.id === next[i]!.id && m.loaderData === next[i]!.loaderData,
  ) &&
  deepEqual(ms[ms.length - 1]!.search, next[next.length - 1]!.search)

const defaultRetention = /* @__PURE__ */ retainByCount({
  maxVisited: 5,
  maxPreloaded: 2,
})

function publish(reg: Registry, next: Array<AnyRouteMatch>) {
  const st = reg.r.stores
  const traverse = reg.nav && reg.nav !== 'PUSH' && reg.nav !== 'REPLACE'
  reg.nav = undefined
  const prev = reg.chain
  const chain: Array<Slot> = []
  let owner: Slot | undefined
  for (let i = 1; i < next.length; i++) {
    const m = next[i]!
    const q = listOf(reg, owner, next[i - 1]!.routeId, reg.g)
    if (q) {
      let s = q.m.get(keyOf(m))
      if (
        s?.z &&
        (s.preloaded
          ? // A prerender never subscribed, so it can only show what it rendered.
            !fresh(s.L!.ms, next)
          : !traverse &&
            (reg.r.routesById[m.routeId].options.activity?.restore ??
              reg.o.restore) === 'traverse')
      ) {
        remove(reg, s)
        s = undefined
      }
      if (s) {
        s.g = false
        if (s.e === 1 && m.status === 'success' && !m.invalid) {
          s.e = 0
        }
      }
      chain.push((owner = s ?? createSlot(reg, q, m, owner)))
    }
  }

  let lane: Lane | undefined
  for (let j = prev.length - 1; j >= 0; j--) {
    const s = prev[j]!
    const q = s.q
    if (!s.x && !chain.includes(s)) {
      if (
        !next.some((m) => m.routeId === q.r) &&
        (!q.o || chain.includes(q.o))
      ) {
        // The outlet itself unmounts.
        ;(q.o?.c ?? reg.root).delete(q.r)
        q.m.forEach((t) => remove(reg, t))
        continue
      }
      // Pin what the slot presented, never the in-flight location or status.
      lane ??= {
        l: st.resolvedLocation.get() ?? st.location.get(),
        i: st.ids.get(),
        ms: st.matches.get(),
      }
      const m = laneMatch(lane, s.r)
      if (
        !s.y ||
        s.e ||
        m?.status !== 'success' ||
        m.invalid ||
        !eligible(reg, m)
      ) {
        remove(reg, s)
      } else {
        pin(reg, s, lane)
      }
    }
  }

  for (const s of chain) {
    if (s.z) {
      s.z = false
      s.L = undefined
      s.preloaded = false
      reg.lru.delete(s)
      reg.rv.push(s)
    }
  }
  // Visible lists present the new chain; dormant lists stay put.
  const present = (lists: Map<string, List>) =>
    lists.forEach((q) => sync(q, chain.find((t) => t.q === q)?.k))
  present(reg.root)
  chain.forEach((s) => s.c && present(s.c))
  reg.chain = chain
  if (reg.rv.length) {
    reg.p.set((count) => count + 1)
  }
  evict(reg)
}

function handle(reg: Registry, event: CacheLifecycleEvent) {
  if (event.type === 'commit') {
    publish(reg, event.matches)
  } else if (event.type === 'preload') {
    reg.o.prerender?.(reg, event)
  } else {
    const filter = event.filter ?? (() => true)
    for (const s of [...reg.lru]) {
      if (filter(s.match)) {
        remove(reg, s)
      }
    }
    for (const s of reg.chain) {
      if (filter(reg.r.stores.byRoute.get(s.r)?.get())) {
        s.e = event.type === 'clearCache' ? 2 : s.e || 1
      }
    }
  }
}

function getRegistry(
  router: AnyRouter,
  o: ActivityOutletOptions,
  g: boolean,
): Registry {
  const owner: Slot | undefined = (router.stores as any).$
  let reg = owner?.R ?? registries.get(router)
  if (!reg) {
    const r: Registry = (reg = {
      r: router,
      o,
      g,
      root: new Map(),
      chain: [],
      lru: new Set(),
      rv: [],
      p: createAtom(0),
    })
    registries.set(router, r)
    router._lifecycle = (event) => handle(r, event)
    router.history.subscribe(({ action }: { action: { type: string } }) => {
      r.nav = action.type
    })
    // Hidden views keep their DOM, so core's `getElementById(hash)` can hit a
    // hidden duplicate id; scroll to the visible one instead.
    router.subscribe('onRendered', ({ toLocation: { hash, state } }) => {
      const scroll = state.__hashScrollIntoViewOptions ?? true
      if (hash && scroll && !document.getElementById(hash)?.checkVisibility()) {
        Array.from(document.querySelectorAll(`[id="${CSS.escape(hash)}"]`))
          .find((el) => el.checkVisibility())
          ?.scrollIntoView(scroll)
      }
    })
    // Dormant-listener replay: runs once the presented matches are published,
    // so React re-renders exactly the consumers whose selection changed while
    // hidden, in the reveal render.
    r.p.subscribe(() => {
      const revealed = r.rv
      r.rv = []
      revealed.forEach((s) => {
        const parked = s.d
        s.d = []
        parked.forEach((listener) => listener(undefined))
      })
    })
  }
  return reg
}

const SlotBody = ({ s }: { s: Slot }) => {
  React.useInsertionEffect(() => {
    s.w = true
    if (s.g) {
      queueMicrotask(() => s.g && remove(s.R, s))
    }
  }, [s])
  React.useLayoutEffect(() => {
    s.y = true
  }, [s])
  return <Match routeId={s.r} />
}

const wrap = (parentId: string, router: AnyRouter, match: React.ReactNode) =>
  parentId === rootRouteId ? (
    <React.Suspense fallback={renderPending(router)}>{match}</React.Suspense>
  ) : (
    match
  )

const SlotView = React.memo(function SlotView({
  s,
  on,
}: {
  s: Slot
  on: boolean
}) {
  const body = React.useMemo(
    () => (
      <routerContext.Provider value={s.lens}>
        {wrap(s.q.r, s.lens, <SlotBody s={s} />)}
      </routerContext.Provider>
    ),
    [s],
  )
  return <Activity mode={on ? 'visible' : 'hidden'}>{body}</Activity>
})

function useActivityOutlet(
  o: ActivityOutletOptions,
  g: boolean,
  retention?: CacheEvictFn,
) {
  const router = useRouter()
  const routeId = React.useContext(matchContext)!

  if (isServer ?? router.isServer) {
    const matches = router.stores.matches.get()
    const index = matches.findIndex((m) => m.routeId === routeId)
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

  const reg = getRegistry(router, o, g)
  const owner: Slot | undefined = (router.stores as any).$
  let q = listOf(reg, owner, routeId)
  if (!q) {
    // First render of this outlet: adopt the child it presents.
    q = listOf(reg, owner, routeId, true)!
    const matches = router.stores.matches.get()
    const child = matches[matches.findIndex((m) => m.routeId === routeId) + 1]
    if (child) {
      const s = createSlot(reg, q, child, owner)
      if (owner?.z) {
        s.preloaded = owner.preloaded
        pin(reg, s, owner.L!)
      } else {
        reg.chain.splice(owner ? reg.chain.indexOf(owner) + 1 : 0, 0, s)
      }
      sync(q, s.k)
    }
  }
  if (retention) {
    q.p = retention
  }

  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [notFound, error] = useSelector(
    router.stores.getMatchStore(routeId),
    (m) => [!!m?._notFound, m?.error] as const,
    { compare: (a, b) => a[0] === b[0] && a[1] === b[1] },
  )
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const [entries, active] = useSelector(owner ? view(owner, q.a) : q.a)

  const out = entries.map((s) => (
    <SlotView key={s.n} s={s} on={!notFound && s.k === active} />
  ))
  if (notFound) {
    out.push(
      <React.Fragment key="">
        {renderRouteNotFound(router, router.routesById[routeId], error)}
      </React.Fragment>,
    )
  }
  return out
}

/**
 * Creates the `outlet` router option that keeps the route UI a navigation
 * leaves mounted in a hidden React `<Activity>` and reveals it with its state,
 * DOM and fresh router values when a navigation returns to it.
 *
 * Returns `undefined` when React has no `<Activity>` (before React 19.3), so
 * the router renders plain outlets.
 *
 * @experimental
 */
export function createActivityOutlet(
  options: ActivityOutletOptions = {},
): React.ComponentType | undefined {
  return Activity && (() => useActivityOutlet(options, true))
}

/**
 * An `<Outlet />` that keeps the UI of the child routes it leaves mounted in
 * a hidden React `<Activity>`, for layouts that cache without the router-wide
 * `outlet` option. Renders a plain `<Outlet />` before React 19.3.
 *
 * @experimental
 */
export function ActivityOutlet(props: { retention?: CacheEvictFn }) {
  const CustomOutlet = useRouter().options.outlet
  return CustomOutlet ? (
    <CustomOutlet />
  ) : Activity ? (
    <ScopedOutlet {...props} />
  ) : (
    <Outlet />
  )
}

const scoped: ActivityOutletOptions = {}
function ScopedOutlet(props: { retention?: CacheEvictFn }) {
  return useActivityOutlet(scoped, false, props.retention)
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
  opts: { default?: boolean } = {},
): ActivityPrerender {
  return (
    reg: Registry,
    event: Extract<CacheLifecycleEvent, { type: 'preload' }>,
  ) => {
    const router = reg.r
    const matches = event.matches
    if (
      router.stores.status.get() !== 'idle' ||
      matches.some((m) => m.status !== 'success')
    ) {
      return
    }
    let owner: Slot | undefined
    for (let i = 1; i < matches.length; i++) {
      const m = matches[i]!
      const q = listOf(reg, owner, matches[i - 1]!.routeId, reg.g)
      if (q) {
        const s = q.m.get(keyOf(m))
        if (s && !s.g) {
          owner = s
          continue
        }
        // Applies to every route the prerender mounts.
        const rest = matches.slice(i)
        const prefs = rest.map(
          (d) => router.routesById[d.routeId].options.activity?.prerender,
        )
        if (
          rest.every((d) => eligible(reg, d)) &&
          (event.options.prerender ??
            (!prefs.includes(false) &&
              (prefs.includes(true) || (opts.default ?? true))))
        ) {
          const t = s ?? createSlot(reg, q, m, owner)
          t.g = false
          t.preloaded = true
          pin(reg, t, {
            l: event.location,
            i: matches.map((match) => match.routeId),
            ms: matches,
          })
          sync(q, q.a.get()[1])
          wake(owner)
          evict(reg)
        }
        return
      }
    }
  }
}
