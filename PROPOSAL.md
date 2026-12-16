# Shared triggers for Link and Hydrate

**Experimental React prototype.** Keep one backward-compatible Link today.
Share the functions that decide **when** to act. Let Link and Hydrate
decide **what** to do and how long to listen. In v2, make Link strategies
opt-in functions only. Solid, Vue and view-cache integration come later.

```tsx
import { Link } from '@tanstack/react-router'
import { hover, idle } from '@tanstack/react-router/triggers'

function ProductLink({ id }: { id: string }) {
  return (
    <Link
      to="/products/$id"
      params={{ id }}
      preload={{ code: idle(), data: hover() }}
    >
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

`data` is today's `router.preloadRoute`, not a second data-only pipeline.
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
    <StoreLink to="/deals" preload={{ ...policy, data: hover({ delay: 100 }) }}>
      Warm on idle, load on sustained hover
    </StoreLink>
    <Link to="/account" preload={{ code: policy.code }}>
      Warm code only
    </Link>
    <Link to="/cart" preload={focus()}>
      Full preload on focus only
    </Link>
    <Link to="/logout" preload={false}>
      No speculation
    </Link>
  </>
)
```

Omitting `preload` inherits the entire default. An explicit value replaces
it. A trigger means `{ data: trigger }`. Each target accepts a trigger or
`false`. Spread the **raw** policy for partial overrides; implicit merging
could accidentally load private or expensive data.

Inline plans work. For lists, hoist a static policy or prepare it once
with `preloadPlan`. Preparation flattens and deduplicates triggers without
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
one promise per matched route **within that wakeup**. Different IDs can
share JS, not loader results. Distinct modules can still arrive in a burst.
Measure that before adding a queue or priority API.

## Compatibility and migration

Keep [today's React Link](packages/react-router/src/link.tsx) behavior:
string strategies, defaults and overrides, disabled/external links,
`reloadDocument`, event cancellation, modified clicks and SSR. Opt in
by migrating one policy at a time:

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
away in v2, when all strategies require explicit imports.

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

**No rendering parity claim yet.** Production `Link` and `createLink`
comparisons against `50f9be67b8` used disabled and legacy intent policies.
With a separate reference for markup, [one client pair](https://app.codspeed.io/TanStack/router/runs/compare/6b22cafb50888e5a2feeaf58..6b22cac9c616fe4fda4687cb)
flagged three improvements and [the reverse](https://app.codspeed.io/TanStack/router/runs/compare/6b22cb2750888e5a2feeaf5f..6b22cb5350888e5a2feeaf62)
five regressions. [Identical baselines](https://app.codspeed.io/TanStack/router/runs/compare/6b22cafb50888e5a2feeaf58..6b22cb2750888e5a2feeaf5f)
shifted 3–7%. [One SSR pair](https://app.codspeed.io/TanStack/router/runs/compare/6b22ca7a50888e5a2feeaf3d..6b22ca69d1bef94b2c2d2e89)
flagged no significant change; [another](https://app.codspeed.io/TanStack/router/runs/compare/6b22ca8cd1bef94b2c2d2e95..6b22ca9d50888e5a2feeaf41)
flagged 3–6% regressions. The production catalog's SSR Link render body
matched the baseline; only the unused memo comparator dropped out.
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

Against `50f9be67b8`, one ten-product pair with disabled and legacy intent
flagged no significant change for [warm SSR](https://app.codspeed.io/TanStack/router/runs/compare/6b22d15b9d01ededacf3da13..6b22d1659d01ededacf3da17)
or [mount with and without focus](https://app.codspeed.io/TanStack/router/runs/compare/6b22d178d9f09ce00378634c..6b22d18cd1bef94b2c2d2f87).
The [keyboard journey](e2e/react-router/preload-triggers/tests/preload.spec.ts)
and [Hydrate](e2e/react-start/preload-triggers) passed with React Compiler
on and off. Tab left item 1 after 25 ms; only item 2 preloaded after 50 ms.
Enter reused its result. The [split-route benchmark](benchmarks/browser-nav/README.md)
recorded one loader call per click, even in flight. All eight warm commit
and paint gates were within the noise band vs `8bcbdbcd84`; cold paint
was inconclusive. Against `50f9be67b8`, the separate 500-Link active-state
update control at 4x CPU was inconclusive for both paths. These tests
measure navigation, not rendering parity.

**[Production JS](benchmarks/bundle-size/README.md)**, bytes added (raw /
Brotli / gzip). Existing fixtures compare with `50f9be67b8`; opt-in rows
compare with the same split product Link set to `false` on this build.

| Fixture                                   |               Initial |            All chunks |
| ----------------------------------------- | --------------------: | --------------------: |
| TanStack Router (React) minimal           |       613 / 223 / 256 |       613 / 255 / 257 |
| TanStack Start (React) deferred hydration |       903 / 244 / 330 |     1,935 / 647 / 747 |
| Idle code + hover or focus data           | 3,656 / 1,169 / 1,309 | 3,656 / 1,150 / 1,308 |
| Same policy via `preloadPlan`             | 3,730 / 1,239 / 1,328 | 3,730 / 1,219 / 1,326 |

TanStack Router (React) minimal shed 1,990 raw bytes vs the first prototype. Legacy
strings share the timer and observer, not the plan engine. The control
omits that engine and code warming. Neither opt-in bundle retains media,
visibility gating or custom factories; their lazy chunk sizes match the control.

**Hydrate only.** Keep TanStack Start's `when={visible()}` and change only
the `prefetch={idle()}` import from `@tanstack/react-start/hydration` to
`@tanstack/react-router/triggers`. Even without a Link trigger, `_l` keeps
`LinkPlan` and route code warming in the initial chunk: **+2,390 / +781 /
+868** bytes overall on startup. Across all chunks the delta reverses to
**−6,685 / −2,018 / −2,206**: the lazy route drops `GenericHydrate` and
interaction replay. This is a size comparison, not a drop-in replacement:
only TanStack Start's idle strategy supplies a timeout and timer fallback
by default.

**Deferred:** `createLink` hosts must forward props and a stable element
ref. If the host swaps its element independently, key the Link to remount
it. Revisit retired bindings after HMR, arbitrary event replay and
[`never()` after client navigation](https://github.com/TanStack/router/issues/8668)
separately. The latter should render children normally on client navigation.
Keep all new APIs and input forms marked experimental.
