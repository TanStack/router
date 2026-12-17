# Shared triggers for Link and Hydrate

**Experimental React prototype.** Keep one backward-compatible Link today.
Share the functions that decide **when** to act. Let Link and Hydrate
decide **what** to do and how long to listen. In v2, make Link strategies
opt-in functions only. Solid, Vue and view-cache integration come later.

```tsx
import { Link } from '@tanstack/react-router'
import { hover, idle, preloadPlan } from '@tanstack/react-router/triggers'

const product = preloadPlan({ code: idle(), data: hover() })

function ProductLink({ id }: { id: string }) {
  return (
    <Link to="/products/$id" params={{ id }} preload={product}>
      View product
    </Link>
  )
}
```

**Independent schedules, overlapping work.** If idle comes first, import
the matched route modules, including split loaders, without calling
`beforeLoad` or any loader. Hover then starts the usual full route preload.
If hover comes first, start that full preload immediately, including UI
imports. Navigation never waits for a trigger.

`data` uses the same [full preload implementation](packages/router-core/src/load-client.ts)
as `router.preloadRoute`. It passes the firing factory separately so a
fixed Link retains its cached destination. It doesn't call through a
wrapper around the public method. Legacy Links still call that method.
A cold split loader needs its own module to execute, not the unrelated UI.
Equal triggers on both targets start only the full preload. That doesn't
guarantee every module is imported: a guard can stop a branch, and fresh
data or `preload: false` can skip a loader.

## Defaults and overrides

```tsx
import {
  createLink,
  createRouter,
  type PreloadPlan,
} from '@tanstack/react-router'
import {
  any,
  focus,
  hover,
  idle,
  preloadPlan,
} from '@tanstack/react-router/triggers'

const policy = {
  code: idle(),
  data: any(hover(), focus()),
} satisfies PreloadPlan
const router = createRouter({ routeTree, defaultPreload: preloadPlan(policy) })

// React 19; use forwardRef for React 18.
const StoreLink = createLink((props: React.ComponentPropsWithRef<'a'>) => (
  <a {...props} />
))

const links = (
  <>
    <Link to="/catalog">Use the router default</Link>
    <StoreLink
      to="/deals"
      preload={preloadPlan({ ...policy, data: hover({ delay: 100 }) })}
    >
      Warm on idle, load on sustained hover
    </StoreLink>
    <Link to="/account" preload={preloadPlan({ code: policy.code })}>
      Warm code only
    </Link>
    <Link to="/cart" preload={preloadPlan({ data: focus() })}>
      Full preload on focus only
    </Link>
    <Link to="/logout" preload={false}>
      No speculation
    </Link>
  </>
)
```

Omitting `preload` inherits the entire default. An explicit value replaces
it. Each target accepts a trigger or `false`. An empty plan disables
speculation, just like `false`. For partial overrides, spread the original
options before calling `preloadPlan`.

**Candidate: one new Link input.** Compared with `5266c4eb1b`, even a
single trigger needs `preloadPlan({ data: focus() })`. The extra call
keeps Link scheduling out of shared triggers and removes input resolution
from Link. Hydrate still accepts triggers directly for prefetch.
For lists, hoist the plan. Preparation flattens and deduplicates triggers without
subscribing. Each Link still owns its element, destination and timers.
React compares `preload` by reference; equivalent bindings survive a
rerender even when the plan object is new. A stable plan alone doesn't
avoid rendering when children or other props change. Don't depend on
React Compiler to share values between rows or requests.

## Compose triggers, not tasks

```ts
import {
  any,
  createTrigger,
  focus,
  hover,
  idle,
  visible,
  whileVisible,
} from '@tanstack/react-router/triggers'

// The command palette emits this event on its highlighted result.
const highlighted = createTrigger(({ element, fire, signal }) => {
  element.addEventListener('result-highlighted', fire, { signal })
})

const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
  const timer = setTimeout(fire, ms)
  return () => clearTimeout(timer)
})

const interested = any(hover({ delay: 100 }), focus(), highlighted())
const warm = any(visible(), idle())
const conservative = whileVisible(idle())
```

Define custom factories once. Call them like built-ins, e.g. `after({ ms: 500 })`.
Setup can return cleanup. Keep nested options and callbacks stable: plain
option records compare shallowly. [Shared implementation](packages/router-core/src/triggers.ts).

- `any` forwards each firing child. A Link can preload again after leaving
  and returning. `whileVisible` arms its child only after visibility is
  reported. Leaving cancels waits, not imports. It doesn't replay earlier
  events; use direct hover or focus for a fast-opening menu.
- `hover()` ignores touch. `intent()` includes non-touch pointer entry,
  focus and immediate touch start. `focus()` and `touchStart()` also work
  separately. `media(query)` follows `matchMedia`.
- `visible()` uses `IntersectionObserver` with a `0px` margin. `idle()`
  uses `requestIdleCallback` with no timeout unless explicitly supplied.
  Missing APIs don't fire; choose another trigger or supply a polyfill.
- `preloadTrigger` in `shouldReload` and the loader identifies the firing
  **factory**, e.g. `preloadTrigger === hover`, not `hover()`. A click
  joining the load doesn't change the original invocation. Navigation,
  legacy and imperative loads have no factory. `preload`, `cause` and cache
  keys stay unchanged. See the [loader example](docs/router/guide/preloading.md).

## Use the same value with Hydrate

```tsx
import { Hydrate } from '@tanstack/react-start'
import {
  condition,
  interaction,
  onTrigger,
} from '@tanstack/react-start/hydration'

function ReviewsPanel({ open }: { open: boolean }) {
  return (
    <Hydrate
      prefetch={warm}
      when={onTrigger(any(condition(open), interaction()))}
    >
      <Reviews />
    </Hydrate>
  )
}
```

The same `warm` works as a Link's `code` trigger. Unlike Link, each
hydration phase fires once. Hydration wins over a pending prefetch wait
and starts or joins the import. The gate never closes again. Keep
procedural prefetch and `waitFor` for sequencing; `split={false}` allows
the callback but not a code-prefetch strategy.

[Existing TanStack Start strategies](https://tanstack.com/start/latest/docs/framework/react/guide/deferred-hydration)
carry more than a signal. `condition` reads current state; `interaction`
needs SSR markers, early capture and replay. Keep those in [TanStack Start](packages/react-start-client/src/hydration/triggers.ts).
Generic DOM events don't imply replay. `any` preserves each child's allowed
hosts and phases; `load()` and `never()` aren't ordinary subscriptions.
Keep `onTrigger` explicit so existing lightweight strategies don't pull in
the generic renderer and replay code. Existing TanStack Start defaults,
including the 600px visibility margin and idle fallback, stay unchanged.

## Warming code

The [baseline](https://github.com/TanStack/router/blob/50f9be67b882cf4922cec9e9f0bef099dd237920/packages/router-core/src/router.ts#L2850-L2860)
imports and invokes a split loader together. The prototype adds
`lazyFn(...).preload()` to import without invocation. The [splitter](packages/router-plugin/src/core/code-splitter/compilers.ts)
already supplies the importer. Normal calls still import as before unless
they can join an explicit warm-up. Failed imports can retry.

```ts
import { preloadRouteCode } from '@tanstack/react-router'

const ready = await preloadRouteCode(router, {
  to: '/products/$id',
  params: { id: '42' },
})
```

[Match the internal destination](packages/router-core/src/preloadRouteCode.ts)
and warm lazy route definitions, normal/pending components and split
loaders in parallel. This doesn't navigate or populate data caches.
Imports still evaluate module top-level code. `false` means readiness
is unconfirmed; unhandled import failures reject. Only confirmed success
retires a Link's code bindings. Data bindings remain live.

For 100 product IDs, share one idle callback per router and timeout and
one promise per matched route **including its parents, within that wakeup**.
Different IDs can share JS, not loader results. Distinct modules can still
arrive in a burst. Measure that before adding a queue or priority API.

## Compatibility and migration

Keep [today's React Link](packages/react-router/src/link.tsx) behavior:
string strategies, defaults and overrides, disabled/external links,
`reloadDocument`, event cancellation, modified clicks and SSR. Opt in
by migrating one policy at a time. For example, replace `preload="intent"`
with `preload={preloadPlan({ data: intent({ delay: 50 }) })}`. The table
shows the `data` trigger:

| Today        | Explicit starting point                       | Difference                                       |
| ------------ | --------------------------------------------- | ------------------------------------------------ |
| `'intent'`   | `intent({ delay: 50 })`                       | Move `onMouseEnter` guards to `onPointerEnter`.  |
| `'viewport'` | `visible({ rootMargin: '100px', delay: 50 })` | Bare `visible()` uses `0px`.                     |
| `'render'`   | `mount()`                                     | Once per new binding, not once per mounted Link. |

Only strings read `preloadDelay` and `defaultPreloadDelay` (50 ms).
Bare `intent()` and `visible()` have zero delay. A recycled row changing
destination can fire `mount()` again, as can development Strict Mode.
A trigger firing doesn't necessarily execute a loader.

Server rendering returns static props before binding. Client-only
factories are inert on the server, though JSX still evaluates their
arguments. [React Server Components](docs/start/framework/react/guide/server-components.md#router-links-in-server-components)
pass props across Flight: create plans in a client module, inherit the
client default or use legacy strings there.

**Why not `/future`?** A wrapper keeps legacy code. Even a separate Link
sharing only navigation logic would leave the old Link reachable through
[route classes and RouteApi](packages/react-router/src/route.tsx). Mixed
apps pay for both. Such an entry would have to ignore inherited strings
with a diagnostic; import-only v2 migration would require already migrated
defaults and route factories. Prefer one additive entry now. Keep optional
factories as named imports, not a registry. The legacy bundle floor goes
away in v2, when all strategies require explicit imports. Replacing the
actual Link across route classes in a temporary production build saved
809 initial minified bytes on minimal and 681 on the prepared fixture
versus `20100377f5`. See [V2.md](V2.md#link-handling) for the matched
measurements and migration.

## Alternative: make the schedule own its lifetime

If we can require stable policy references, a schedule could pair
independently imported triggers and actions. Sketch, not implemented:

```tsx
const interested = any(hover({ delay: 80 }), focus())
const products: LinkSchedule = (on) => {
  on(idle(), preloadCode)
  on(interested, preloadData)
}

<Link to="/products" preload={products} />
<Hydrate when={onTrigger(interested)}>...</Hydrate>
```

Bind once per schedule and destination. Share a subscription for the same
source reference, compose events with React handlers, and dispose the
whole schedule on replacement. Data-only schedules need not import code
warming; a future view-cache action could own its own prerequisites.
This removes per-leaf matching across updates and the fixed code/data
dispatch. It does **not** remove destination tracking, cancellation,
autofocus handling, idle batching or the need for hydration replay.
Keep TanStack Start's `interaction` and `condition` outside shared groups
if removing host-specific metadata.

The price is observable: an inline schedule restarts a hover at 60 of
80 ms, even for a label change. Separately constructed equivalent leaves
no longer collapse across actions. A stricter `const ProductLink =
createPreloadLink({ code: idle(), data: interested })` makes stability
automatic and keeps the original Link free of a plan bridge, but each
policy is a different component. A switch can remount a focused anchor.
The factory needs shared navigation internals and its own explicit default;
inheriting legacy strings brings the old scheduler back. Prefer the
ordinary Link while inline policies and per-row overrides are requirements.

## Later: lazy route discovery

[React Router](https://reactrouter.com/explanation/lazy-route-discovery)
batches discovery of rendered links independently of prefetch. A future
`{ discover: mount(), code: visible(), data: intent() }` could warm route
metadata on mount without importing modules or running loaders. If code,
data or navigation comes first, start or join missing discovery before
final matching. Never wait for another trigger.

The router would batch and deduplicate requests for internal destinations,
not masked URLs. Keep `href` synchronous by default on server and client:
ship the necessary parameter stringifiers, search middleware and masking
rules up front. Neither `loaderDeps` nor loader results build the URL.

An opt-in wrapper could suspend a **new client Link** for missing URL rules
before rendering it. Start discovery there, outside `getSnapshot`: the
Link's triggers can't fire until it commits. Prime the rules used by SSR
before hydration. Avoid suspending existing links on router updates:
[React warns](https://react.dev/reference/react/useSyncExternalStore#caveats)
that a fallback can replace visible content. Discovery would extend the
two-target executor; don't add a scheduler or cost for full-tree apps now.

## Later: React view cache

[#9145 at `3f58298`](https://github.com/TanStack/router/pull/9145) proposes
[separate data and prerender schedules](https://github.com/TanStack/router/blob/3f582980c9e3baf4c6b067d1715e818a3f8210b7/packages/react-router/src/link.tsx#L352-L394),
not code-only warming. This is hidden React rendering, not browser document
prerendering. Don't ship a placeholder key or dependency now.

If it lands, the view-cache entry could extend the plan with
`{ code: idle(), data: interested, prerender: pointerDown() }`.
Press must start or join a full preload even if the data schedule is off.
Only successful matches reach the [outlet's policy](https://github.com/TanStack/router/blob/3f582980c9e3baf4c6b067d1715e818a3f8210b7/packages/react-router/src/viewCache.tsx#L697-L757).
The outlet decides whether to render, retain or evict. A render veto
doesn't undo a fetch. Coordinate the object API before shipping either.

## Other frameworks

Official guidance reviewed 2026-12-16:

- [SvelteKit](https://svelte.dev/docs/kit/link-options) lets links or ancestors
  set code to `eager`, `viewport`, `hover` or `tap` and data to `hover` or
  `tap`. Data also loads code. This is the closest precedent.
- [React Router](https://reactrouter.com/api/components/Link) uses
  `prefetch="none|intent|render|viewport"` for data and modules together.
  `discover` separately controls route discovery.
- [Angular](https://angular.dev/guide/templates/defer) separates `on` from
  `prefetch on` and [hydration](https://angular.dev/guide/incremental-hydration).
  Multiple triggers are alternatives; `when` latches.
- [Vue 3.5+](https://vuejs.org/guide/components/async.html#lazy-hydration)
  provides importable hydration strategies and custom teardown. Its
  [3.5.13 implementation](https://github.com/vuejs/core/blob/v3.5.13/packages/runtime-core/src/apiAsyncComponent.ts#L123-L137)
  can import before installing the strategy. Delaying hydration alone
  doesn't delay JS.

## Evidence and open decisions

**Rendering cost.** [Paired ten-product catalog](benchmarks/client-nav/README.md#paired-link-catalog-codspeed-walltime),
`3eee8e97cb` vs pre-feature `50f9be67b8`. Local CodSpeed walltime minima,
four balanced processes per side. Positive means more time. Intervals
are paired 95% estimates across processes, not individual iterations.
The control loads an independent copy of the original in each process.

| Operation      | Disabled vs original | Legacy intent vs original | Prepared vs current intent |
| -------------- | -------------------: | ------------------------: | -------------------------: |
| Warm SSR       |   +1.1% [−0.6, +2.9] |        +1.3% [+0.5, +2.1] |                        n/a |
| Mount          |   +1.2% [+0.2, +2.2] |        +1.6% [−1.8, +5.1] |         +4.9% [+4.4, +5.4] |
| Parent update  |   +4.7% [+2.3, +7.1] |        +4.4% [+1.8, +7.1] |         +1.9% [−0.9, +4.8] |
| Focus one Link |   +0.4% [−3.8, +4.8] |        +0.2% [−1.8, +2.3] |         +0.4% [−2.7, +3.7] |

The [client](https://app.codspeed.io/TanStack/router/runs/6b230d9e637b301bfcb309de)
update regression was larger than the identical-build drift (+1.7% disabled,
+0.4% intent). The [SSR](https://app.codspeed.io/TanStack/router/runs/6b230fc004250d41c7d46b75)
intent control moved +1.5%. Don't claim parity. One potentially contended
SSR run was replaced in isolation. Focus measures scheduling before the
dwell, not a loader. No local flamegraphs were available on macOS.

A [separate update-only probe](https://app.codspeed.io/TanStack/router/runs/6b2311aff6cb2ec616dd1356)
compared `children` by reference before walking the props. This skips a
redundant search comparison for fresh JSX. Versus the original, disabled
was +0.2% [−7.3, +8.3] and intent +0.3% [−1.9, +2.6]. This is promising,
but the run order differed from the full suite, the disabled interval
was wide and it added 36 initial bytes to all three fixtures. Keep this
general memoization change separate; it doesn't remove plan setup costs.
[Removing legacy strategies](https://app.codspeed.io/TanStack/router/runs/compare/6b22c738de2f30541aff81be..6b22c778417f8fb0ffc88eb2)
also moved cases that never ran the changed code. There's no reliable
evidence of a large `/future` rendering advantage.

The stress list has 200 Links but 40 destinations. Two forced parent
updates render 400 Links; stable props render none, though the outer
`createLink` wrapper still runs. The [kitchen-sink users list](examples/react/kitchen-sink-file-based/src/routes/dashboard.users.route.tsx)
instead renders up to ten users. They inherit the same `usersView` filters
but each [detail loader](examples/react/kitchen-sink-file-based/src/routes/dashboard.users.user.tsx)
depends on its own `userId` search value. Fresh JSX children on filter
edits prevent a props bailout.
jsdom `flushSync` isn't browser paint. Warm `renderToString` excludes
router setup, unlike the fresh-router SSR workload. Neither measures a
TanStack Start request.

**Keep one setup path.** Deferring event-only setup helped a 200-Link
mount, but 200 `focusin` events without blur aren't a user journey.
Instead, mount ten distinct product URLs with a shared `intent({ delay: 50 })`
plan and focus just the second link. In [one order](https://app.codspeed.io/TanStack/router/runs/compare/6b22d1069d01ededacf3d9fc..6b22d1209d01ededacf3da04)
mount regressed alongside the disabled control; [reversing the order](https://app.codspeed.io/TanStack/router/runs/compare/6b22d14fd9f09ce003786341..6b22d1379d01ededacf3da0a)
didn't reproduce it. Neither pair flagged a combined mount + focus gain.
First focus alone took 1.2 µs longer in both pairs, but [identical eager
builds](https://app.codspeed.io/TanStack/router/runs/compare/6b22d1069d01ededacf3d9fc..6b22d14fd9f09ce003786341)
varied by as much (29.8 vs 28.5 µs). Blur and teardown were outside timing.

**Keep waits independent, even within a target.** Comparing a whole plan
and replacing it on any change moved prepared Link size by just
−55 / +26 / −18 bytes initially (−55 / +9 / −22 overall), zero on disabled
Links. Changing the data delay restarted a 500 ms code timer. Replacing
just the data group would still lose a pending hover if its sibling focus delay changes:
a stationary pointer won't enter again. [Both cases](packages/react-router/tests/preload-triggers.test.tsx)
work with inline plans and per-leaf reuse. No `useMemo` required.
[CodSpeed](https://app.codspeed.io/TanStack/router/runs/compare/6b232284874ad0142c550651..6b2323b92463cc3c061dc127)
flagged no change for equivalent inline plans. With a changed idle timeout,
two updates of 200 Links took 1.54 ms at the median, 1.94 ms with whole-plan
replacement and 1.50 ms after restoring per-leaf reuse.

**Keep idle batching.** Replacing the batch and its route cache with one
cancellable callback per Link removed 351 / 131 / 150 bytes initially and
351 / 149 / 152 overall on prepared Links, zero on disabled Links. The
split loader still imported once for 100 product URLs, but a custom
component preload ran 100 times instead of once. Two IDs sharing a failed
import also reported the same failure twice. Batching forgets failures after
that wakeup, so a later request can retry.
[Synchronous dispatch](https://app.codspeed.io/TanStack/router/runs/compare/6b232284874ad0142c550651..6b2324a7874ad0142c55067c)
took 133 µs at the median batched, 216 µs unbatched and
[151 µs batched again](https://app.codspeed.io/TanStack/router/runs/compare/6b232284874ad0142c550651..6b23259ab408ff080819bcb8).
CodSpeed flagged even the identical control. These serialized local runs
are directional: the [benchmark](benchmarks/client-nav/link-performance/client-preload.bench.ts)
delivers callbacks together in jsdom, excluding scheduling, network and
promise settlement. It doesn't measure browser responsiveness.

The [keyboard journey](e2e/react-router/preload-triggers/tests/preload.spec.ts)
and [Hydrate](e2e/react-start/preload-triggers) passed with React Compiler
on and off. Tab left item 1 after 25 ms; only item 2 preloaded after 50 ms.
Enter reused its result. On the prior prototype the [split-route benchmark](benchmarks/browser-nav/README.md)
recorded one loader call per click, even in flight. All eight warm commit
and paint gates were within the noise band vs `8bcbdbcd84`; cold paint
was inconclusive. Against `50f9be67b8`, the separate 500-Link active-state
update control at 4x CPU was inconclusive for both paths. These tests
measure navigation, not rendering parity.

**[Production JS](benchmarks/bundle-size/README.md)**, `3eee8e97cb` minus
`7c575a5e7b` with identical fixtures. Bytes are raw / Brotli / gzip.

| React fixture                             |            Initial |         All chunks |
| ----------------------------------------- | -----------------: | -----------------: |
| TanStack Router minimal                   |   −98 / −116 / −52 |   −98 / −114 / −52 |
| TanStack Router split Link, `false`       |    −96 / −69 / −50 |   −96 / −103 / −47 |
| TanStack Router split Link, `preloadPlan` | −502 / −207 / −162 | −502 / −190 / −162 |
| TanStack Start deferred hydration         |    +51 / +84 / +18 |  +171 / +111 / +34 |

**Cost to users.** Versus `50f9be67b8`, TanStack Router (React) minimal
still adds 382 / 113 / 137 initially and 382 / 144 / 137 overall. Opting
into a plan adds the following bytes versus `false` in the same split
product fixture. These are production rebuilds, not source-map estimates.
The single-target variants changed only the plan in the fixture. All three
lazy chunks kept their raw sizes.

| Plan                          |                  Initial |               All chunks |
| ----------------------------- | -----------------------: | -----------------------: |
| `data: any(hover(), focus())` |     +2,615 / +856 / +941 |     +2,615 / +856 / +939 |
| `code: idle()`                |     +2,627 / +985 / +944 |     +2,627 / +983 / +941 |
| Both                          | +3,217 / +1,059 / +1,186 | +3,217 / +1,075 / +1,186 |

Adding idle to the data plan costs **602 raw bytes**, not all of which
are batching. Both single-target plans keep the shared dispatch code;
`false` drops the plan engine and code warming.
The shared loader lane carries the firing factory separately from the
destination, preserving fixed-location cache hits. Solid and Vue pay
15 initial bytes each for the shared change even without React plans.

Only prepared met the 500-byte initial JS reduction target at this
checkpoint. Minimal fell short by 402 bytes. Rebuilding without the plan
refactor attributes 501 bytes to it in prepared but just 83 in minimal:
the rest already shakes out. Legacy handlers, timers and the commit
bridge stay reachable. [V2.md](V2.md#link-handling) estimates the cost
of keeping legacy behavior separately. Cancelling pending prefetch when
visibility opens the gate costs 131 bytes in the lazy hydration chunk.

**Separate TanStack Start fixes.** Across all 20 scenarios, the only
changes after the Link checkpoint were in deferred hydration. React
retains the original nodes if a provider update forces a fallback before
visibility (`d08905e0fc`): 0 / −136 / 0 initial and +289 / −30 / +109
overall. The fallback avoids serializing every boundary at mount. Releasing
queued interactions after unmount (`88d95b66af`) changed the Solid fixture
by 0 / +10 / 0 initial and +62 / +52 / +33 overall. Both raw increases
are confined to lazy chunks; the initial Brotli changes don't reflect
any removal or addition of initial JS.

**Earlier Hydrate-only experiment** (`40d76112c7`). With TanStack Start's `when={visible()}`, switching just
the `prefetch={idle()}` import from `@tanstack/react-start/hydration` to
`@tanstack/react-router/triggers` adds 712 / 182 / 264 initially (previously
2,390 / 781 / 868). Production source maps show neither `LinkPlan` nor
route warming in any chunk. Total JS falls by 8,262 / 2,576 / 2,773 because
the lazy route drops `GenericHydrate` and interaction replay. Scheduling
differs: only TanStack Start's idle strategy defaults to a timeout and
timer fallback.

**Deferred:** `createLink` hosts must forward props and a stable element
ref. If the host swaps its element independently, key the Link to remount
it. Revisit retired bindings after HMR, arbitrary event replay and
[`never()` after client navigation](https://github.com/TanStack/router/issues/8668)
separately. The latter should render children normally on client navigation.
Keep all new APIs and input forms marked experimental.
