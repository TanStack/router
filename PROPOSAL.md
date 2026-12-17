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

**Host contract.** Forward the props and ref to a stable element. If a
custom host replaces or removes the element independently, key the Link
to remount it. Changing just the consumer ref on the same element and
destination must not restart a wait. After a disable or retarget, queued
events must not reinstall an old subscription or timer. This doesn't
promise which preloads an event already in flight will start. Use the
factories, composition and `createTrigger`, not edits to descriptor fields.

**Prepare operations, not subscriptions.** `preloadPlan` associates each
distinct leaf with a shared function and collects the host event names.
The full preload wins if the same leaf also requests code. At commit a
Link binds each step to its own current destination. A subscription only
dispatches its step; it doesn't choose a target. The data operation
forwards the firing factory to the loader and can run repeatedly. The
code operation retires sibling code waits only after a confirmed warm
while its binding is still live. Moving a leaf between operations changes
the binding even if its options match.

This is the same distinction as [Valibot's pipeline](https://github.com/open-circle/valibot/blob/8bf78616c34fb9d2fa15eae497f4877f1af8335b/library/src/methods/pipe/pipe.ts#L2684-L2729):
the loop invokes prepared actions. It doesn't make the builder itself
tree-shakeable by target. A live `preloadPlan` can reference both actions.
Measure the combinations as well as the base: [TanStack/table#6626](https://github.com/TanStack/table/pull/6626)
reduced the base while growing four combinations.

Sharing a plan shares no hover state. [These two cases](packages/react-router/tests/preload-triggers.test.tsx#L54-L90)
mount three products, passing one plan explicitly or inheriting it from
the router. Only the hovered product enters `beforeLoad` and its loader
at 50 ms; neither sibling preloads.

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

**Alternative: a separate plan-only Link.** A wrapper keeps legacy hooks.
Instead, create two components with fixed policies at module scope. Share
navigation, not effects: the old one keeps string strategies and the new
one only binds plans. The split would have to precede adoption of plans
on ordinary Link; don't take that capability away once released.
But [generated routes](packages/router-generator/src/generator.ts) use
[`createFileRoute`](packages/react-router/src/fileRoute.ts), which imports
`createRoute`. The [route classes and RouteApi](packages/react-router/src/route.tsx)
reference the ordinary Link. Even if all JSX switches to `/future`,
ordinary routes still retain legacy Link. Distinguish old-only, mixed
and plan-only JSX from a build that also replaces the route factories.

Under this option the new component would ignore inherited strings with
a development diagnostic. Existing Links would need their original
string default; pass a plan explicitly on the new component instead.
It could omit `preloadDelay`, string-specific mouse guards and passive
legacy effects, but not navigation, ref forwarding, event cancellation,
SSR or subscription cleanup. Import-only v2 migration would require
already migrated defaults and route factories. No new export is proposed
for the current checkpoint.

**Recommendation:** treat `/future` as a migration path, not a v1 size
win. Keep flat props and today's memoization. A later import-only switch
requires moving menus to explicit active behavior, replacing string
defaults and adjusting route-bound links first.

### One Link with composable active behavior

**A separate `NavLink` isn't required.** Let the same Link opt into
matching with `active`, independently of `preload`. Import a behavior,
not a flag that makes Link import every matcher. Leave today's Link,
`createLink` and route-bound Links unchanged.

```tsx
// Design sketch only. These are not exports in this PR.
import {
  Link,
  activeLink,
  customActiveLink,
} from '@tanstack/react-router/future'

const menuItem = activeLink({
  exact: true,
  activeProps: { className: 'selected' },
})
const section = customActiveLink({
  match: ({ current, next }) =>
    current.pathname === next.pathname ||
    current.pathname.startsWith(`${next.pathname}/`),
  activeProps: { className: 'expanded' },
})

function Menu() {
  return (
    <nav>
      <Link to="/" active={menuItem}>
        Home
      </Link>
      <Link to="/products" active={menuItem} preload={product}>
        Products
      </Link>
      <Link to="/docs" active={section}>
        {({ isActive }) => (isActive ? 'Reading docs' : 'Docs')}
      </Link>
    </nav>
  )
}
```

The descriptor carries **rules, not a result**. Each Link matches its
own resolved destination against the location it displays. A plain Link
does no matching and adds no current-page announcement. An exact page
match sets `aria-current="page"`; style it with
`[aria-current="page"] { font-weight: bold; }` even without `activeProps`.
Partial and custom matches set `data-status="active"` without declaring
an ancestor to be the current page. Opt in to `ariaCurrent: 'page'` or
`'location'` when the matcher establishes that meaning. This distinction
is for the new API only.

**One contract, two import paths.** `activeLink` supplies the standard
matcher. `customActiveLink` requires a pure `match({ current, next,
basepath }) => boolean` and supplies the **same** styling, inactive props,
render children and hydration behavior. No hooks, subscriptions or router
lookups in a matcher. Return a boolean, not a fresh props object on every
location update. The factory owns how to apply it; don't expose mutable
anchor props, refs or event handlers to the matcher. Passing `match` to
`activeLink` also worked but [retained its fallback](#active-behavior-import-costs).
Prefer the separate custom import if custom-only apps should avoid it.
The light marker and status-only helpers below are controls, not a
recommendation to publish four factories.

Keep search values `unknown` until narrowed: these are parsed URLs, not
validated loader inputs. Expose `hash` to custom matchers only with
`includeHash: true`. Such Links render inactive on the server and first
hydration pass, then compare against the browser hash. In a strict
TypeScript consumer sketch, intersecting `NavigateOptions` with host and
behavior props preserved `to`, params, search, ref and render-child
inference. Wrapping the generic Link props in `Omit` lost destination
inference. A generic `includeHash` with a default of `false` kept the
matcher context typed where a union of callback signatures inferred
`any`. This checks the proposed declarations, not a released API.

Custom hosts need the same opt-in. Reserve `active` only on the new Link:
today a host may already use that prop. Plain links still need external
URL classification, SSR and reactive hrefs. The [v2 navigation object alternative](https://github.com/TanStack/router/blob/699f9725db36bd3be36cac82f219b18fa0bcc57f/V2.md#link-handling)
would pass `navigation={linkOptions({ to: '/products' })}` instead. It
loses a [common render bailout](#navigation-object-adoption) unless the
caller hoists the object or the component compares its contents.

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

### What work is necessary?

For one mounted Link, the inputs are its router, displayed and unmasked
destination, history state, and two ordered trigger lists. Flatten `any`,
deduplicate by factory and equivalent options, and give `data` precedence
over identical `code` requests. A binding survives an edit exactly when
its destination and operation still match and its trigger is equivalent.
Changing only history state refreshes the input to the action. It doesn't
restart a wait. A handled click cancels waits; disabling, retargeting or
hiding the Link releases subscriptions.

With `n` distinct leaves, `e` distinct host events and `k` independent
pending waits, the outputs are `e` handlers, the live subscriptions and
enough state to cancel each of the `k` waits independently. A shared plan
must not share those waits. A stable plan can skip matching. A fresh list
can differ at the last leaf, so even proving equality takes `n` comparisons
in the worst case. Only added or removed subscriptions require setup or
teardown. The prototype scans the old bindings for each new one, then
checks survivors before retiring old bindings: quadratic in the worst case,
with no index to build for the common one- or two-leaf plan.
If equality is the only test and no pair matches, all `m × n` pairs within
each operation/factory class of `m` old and `n` new leaves may need checking:
an untested pair could match. This isn't a lower bound for built-ins with
indexable options.

The prepared-step trial maps a normalized list to one more array and `n`
operation/leaf pairs. Keeping a partition index instead would remove that
map and those pairs, but each mounted binding would need its own operation
field. Direct React event leaves avoid a controller and per-event binding
callbacks; nested or custom subscriptions still need cancellation signals.
These are source operations, **not** measured heap allocations, retained
bytes or GC pauses. [V8 can eliminate objects](https://v8.dev/blog/disabling-escape-analysis);
[CodSpeed memory](https://codspeed.io/docs/instruments/memory) counts allocator
calls, not individual JS objects. [React 19.2](https://github.com/facebook/react/blob/v19.2.0/packages/react-reconciler/src/ReactFiberHooks.js#L2632-L2669)
still records an effect with equal dependencies but skips its setup and
cleanup. Bundle bytes measure shipped code, not live memory.
Check both shared and inline plans: the former amortizes plan preparation
over many Links; the latter pays on every render.

Falsifiers include changing one delay during a sibling's dwell, moving a
trigger from `code` to `data`, retargeting during an import, and restoring
focus after Suspense. A first-layout-only gate missed focus on reveal.
Allowing every event to install the committed plan instead let a fallback
taking focus reattach the hidden Link's custom listener on blur (two setups
before reveal instead of one). Cancellation must not reinstall work.

### Large-cut experiments

**Design probes only.** Production Vite variants of `254dbe03c9`, not
changes to the runtime or release measurements. Deltas are minified bytes
**raw / Brotli / gzip**; all chunks include initial. Each row compares
the same workload. Don't add rows across different graphs.

The [generated product fixture](benchmarks/bundle-size/scenarios/react-router-preload-triggers/src/routes/__root.tsx)
uses idle code warming and hover/focus data preloading. Off means `false`;
mixed adds a legacy `Route.Link` with string intent. Menu adds a root Home
link with exact matching, active class and 50 ms intent alongside the
product. Each comparison below is against the additive Link on that workload.
The three lazy chunks stayed at 140, 53 and 118 raw bytes. Flat split
numbers supersede `12b70b1d29`: the first size probe moved the `target`
binding into the optional active module but still read it in shared code.
The corrected version reads `options.target` in shared code.

| Component graph                                      |              Initial |           All chunks |
| ---------------------------------------------------- | -------------------: | -------------------: |
| v1 split, old Link only, off                         |     −207 / −69 / −54 |     −207 / −81 / −54 |
| v1 navigation-object split, old Link only, off       |       −2 / −22 / +30 |       −2 / −21 / +34 |
| v1 split, future only, off                           |     +149 / +15 / +69 |     +149 / +14 / +71 |
| v1 split, future only, prepared                      |     +154 / −39 / +56 |     +154 / −48 / +55 |
| v1 split, mixed                                      |     +154 / +11 / +60 |     +154 / +15 / +55 |
| v1 flat split, old Link only, off                    |       −30 / +3 / +21 |      −30 / −10 / +22 |
| v1 plain, off                                        |   +339 / +167 / +145 |   +339 / +162 / +148 |
| v1 plain, prepared                                   |   +345 / +139 / +132 |   +345 / +135 / +130 |
| v1 plain + legacy, mixed                             |   +345 / +168 / +135 |   +345 / +170 / +137 |
| v1 plain + legacy, mixed, navigation object          |   +486 / +282 / +188 |   +486 / +284 / +186 |
| v1 split, always active, menu                        |     +155 / +31 / +55 |     +155 / +30 / +55 |
| v1 plain + NavLink, menu                             |    +369 / +69 / +143 |    +369 / +59 / +144 |
| v1 plain + NavLink, menu, navigation object          |   +519 / +187 / +198 |   +519 / +177 / +198 |
| v2 redirect route fields to plan-only Link, prepared |   −619 / −238 / −254 |   −619 / −240 / −258 |
| v2 remove route fields, always active, prepared      |   −774 / −281 / −260 |   −774 / −287 / −259 |
| v2 plain, off                                        | −1,608 / −451 / −584 | −1,608 / −448 / −584 |
| v2 plain, prepared                                   | −1,456 / −419 / −514 | −1,456 / −423 / −515 |
| v2 plain, prepared, navigation object                | −1,963 / −604 / −675 | −1,963 / −611 / −672 |
| v2 plain, off, navigation object                     | −2,115 / −610 / −755 | −2,115 / −615 / −755 |
| v2 always active, menu                               |   −774 / −302 / −259 |   −774 / −314 / −260 |
| v2 plain + NavLink, menu                             |   −568 / −106 / −174 |   −568 / −122 / −177 |
| v2 plain + NavLink, menu, navigation object          | −1,069 / −355 / −356 | −1,069 / −372 / −363 |

**Which cuts stand alone?** In v1 the old route fields retain both
active and legacy code. In the static v2 graph below those fields are
absent. The first two rows isolate dropping active behavior; the third
switches the product itself to `NavLink`. The menu comparison actually
imports both components.

| Independent v2 change                           |            Initial |         All chunks |
| ----------------------------------------------- | -----------------: | -----------------: |
| Always active → plain, prepared                 | −682 / −138 / −254 | −682 / −136 / −256 |
| Always active → plain, off                      | −677 / −166 / −236 | −677 / −174 / −237 |
| Plain → NavLink only, prepared                  | +859 / +237 / +326 | +859 / +226 / +320 |
| Always active → plain + NavLink, menu           |  +206 / +196 / +85 |  +206 / +192 / +83 |
| Flat → navigation object, plain, prepared       | −507 / −185 / −161 | −507 / −188 / −157 |
| Flat → navigation object, plain, off            | −507 / −159 / −171 | −507 / −167 / −171 |
| Flat → navigation object, plain + NavLink, menu | −501 / −249 / −182 | −501 / −250 / −186 |

#### Flat Link and opt-in NavLink

**Static component control.** Plain
product links can skip current-page tracking. With both imports, the
active module stays: the split itself costs 206 B, even though removing
legacy code makes the whole v2 graph 568 B smaller than the additive PR.
The mixed v1 graph grows by 345 B. Keep v1 Link and `createLink` intact.

In a persistent layout, ten product links and two exact menu links
pointed at fixed URLs. Four real navigations alternated between
`/product?item=1` and `?item=2`, waiting for `onRendered` each time.
Per switch, the flat split reduced active matches **12 → 2** and Link
renders **4 → 2**, but kept **12 → 12** `buildLocation` calls. Every
anchor kept its node and href. Exactly one menu link had the active class,
render child and `aria-current="page"`. The matching product no longer
announced itself; in this control `NavLink` owns that announcement.
These counts came from separate instrumented builds, outside timing.

Both the flat split and the object variant passed the custom-host and
pending-scope checks below, including internal `target` forwarding on the
corrected flat build. Flat props with fresh equal search and stable
children skipped all ten renders. Fresh JSX still rendered ten but
repeated no location builds, search serialization or plan setup.

**Timing.** Four order-balanced local CodSpeed runs
([1](https://app.codspeed.io/TanStack/router/runs/6b23ee40f881895049f7df5b),
[2](https://app.codspeed.io/TanStack/router/runs/6b23ee8fc2c355f1a9f45c75),
[3](https://app.codspeed.io/TanStack/router/runs/6b23eedff881895049f7df77),
[4](https://app.codspeed.io/TanStack/router/runs/6b23ef2fc2c355f1a9f45c97))
compared the flat v2 split with the supported additive Link, both using
hoisted 50 ms intent plans, and two copies of main using string intent.
Values are percent changes in React/jsdom wall time, with paired 95%
intervals on process log ratios. The first four rows use ten plain links.
The round trip adds both menu links, navigates 1 → 2 → 1 and waits for
both renders and four event-loop turns.

| Flat split workload               | vs supported `2f2ab3ea66` | vs main `f116a075d0` |            Main A/A |
| --------------------------------- | ------------------------: | -------------------: | ------------------: |
| Mount, minima                     |         −1.9 [−4.0, +0.3] |    +0.4 [−1.9, +2.7] |   −0.2 [−2.1, +1.7] |
| Fresh JSX update, minima          |         −3.2 [−8.1, +2.0] |    −5.8 [−9.8, −1.6] |   −0.6 [−4.8, +3.7] |
| Stable text, fresh search, minima |          0.0 [−1.5, +1.5] |    +0.9 [−0.9, +2.6] |   +1.5 [−0.9, +3.9] |
| Five-row churn, minima            |         −2.3 [−3.3, −1.3] |    −2.0 [−6.4, +2.7] |   −1.3 [−6.0, +3.6] |
| Active round trip, minima         |       −19.0 [−35.1, +1.0] |  −19.6 [−36.7, +2.1] | −5.6 [−19.9, +11.3] |
| Same round trip, medians          |       −17.6 [−29.2, −4.1] |  −13.2 [−21.5, −4.2] | +0.6 [−10.8, +13.3] |

The round-trip medians favor the split, but minimum-time intervals
include zero and A/A varies widely. Rely on the work counts, not a
promised speedup. This compares complete variants, not matching alone
or browser paint. It doesn't establish a mount improvement over main.

#### Active behavior import costs

**Prefer one Link for composition, not because it's smaller than the
static split.** In the v2 graph a plain Link paid 179 B more and a fully
styled menu paid 507 B more than the corresponding static components.
The lighter exact marker saved 524 B vs that static menu by omitting
configurable matching, styling, render children and hash handling.
Keep `NavLink` as a size comparison, not a required second component.

Same generated fixture and corrected flat control as above. The inactive
menu keeps the Home anchor, class, 50 ms intent plan and plain product
Link. Only active behavior changes. The custom matcher compares paths
and excludes preview searches. Values are initial and all-chunk minified
bytes **raw / Brotli / gzip**; lazy JS stayed at 140, 53 and 118 raw B.

| Change in the isolated production graph                   |              Initial |           All chunks |
| --------------------------------------------------------- | -------------------: | -------------------: |
| v2 static plain → one Link, prepared                      |      +179 / −3 / +75 |      +179 / −7 / +76 |
| v2 static plain → one Link, off                           |      +179 / +8 / +75 |      +179 / −5 / +79 |
| v2 static NavLink menu → hoisted `activeLink`             |    +507 / +65 / +166 |    +507 / +73 / +166 |
| v2 inactive menu → exact page marker only                 |    +246 / +103 / +84 |    +246 / +105 / +83 |
| v2 inactive menu → custom status only                     |   +398 / +148 / +146 |   +398 / +149 / +144 |
| v2 inactive menu → hoisted `activeLink`                   | +1,277 / +461 / +451 | +1,277 / +469 / +449 |
| v2 inactive menu → inline `activeLink`                    | +1,272 / +488 / +449 | +1,272 / +503 / +447 |
| v2 inactive menu → `activeLink({ match, activeProps })`   | +1,339 / +565 / +470 | +1,339 / +577 / +472 |
| v2 inactive menu → `customActiveLink` with the same props |   +907 / +387 / +323 |   +907 / +409 / +319 |
| v1 main → one Link, old only, off                         | +1,136 / +286 / +430 | +1,136 / +277 / +430 |
| v1 additive PR → one Link, old only, off                  |     +290 / −4 / +145 |    +290 / −15 / +144 |
| v1 static split → one Link, old only, off                 |     +320 / −7 / +124 |     +320 / −5 / +122 |
| v1 static split → one Link, future only, prepared         |   +347 / +105 / +127 |   +347 / +108 / +124 |
| v1 static split → one Link, mixed with `Route.Link`       |    +354 / +90 / +133 |    +354 / +99 / +132 |
| v1 static NavLink menu → hoisted `activeLink`             |   +577 / +175 / +198 |   +577 / +172 / +196 |

**What do existing users pay?** With only the old Link and `preload={false}`,
initial raw JS went from 294,766 B on main to 295,612 B on the additive
PR, 295,582 B in the static split and 295,902 B with composable behavior.
The last **320 B vs static** aren't an unused import. Source maps put
about 170 B in adapting the existing active behavior (matcher context,
configurable marker and method table), 69 B in the scoped snapshot,
48 B in filtering and comparing the new prop only on future Links, and
36 B in dispatch and applying props. The legacy preload path stayed at
548 B. The new factories and plan hooks dropped out. There's no single
optional dependency to remove; v1 still needs its own active behavior.

**What actually tree-shakes?** Switching only the styled custom import
saved **432 / 178 / 147 B** initially and **432 / 168 / 153 B** overall
in v2. Source maps retained the same 363 B of styling/child code and
78 B hash helper in both builds. The 258 B default matcher disappeared;
mapped bytes are attribution, not net deltas. The v1 route classes keep
it, reducing the saving to 34 / 34 / 9 B initially and 34 / 31 / 8 B
overall. With a second menu item using the default matcher, the saving
vanished: v2 **0 / +67 / +5** initially, **0 / +70 / +6** overall;
v1 **0 / +12 / +3**, **0 / +11 / +5**.

The plain v2 build dropped all four pieces: default matcher, projection,
hash helper and exact marker. The marker used normalized path and exact
parsed search, ignored hash and added only `aria-current`. The custom
status control kept hash support but no default matcher or styling.
Keep shared functions as standalone references: reading methods from a
shared object during module initialization retained styling even in the
plain build. Accepting raw `{ match }` instead kept hash and attribute
handling in Link: just **+86 / +74 / +31** initially, **+86 / +85 / +32**
overall for that custom menu, but **+347 / +67 / +138** in both graphs
for every plain prepared v2 consumer vs the static control.

**Behavior.** The existing scoped snapshot calls the selected matcher
with the location and the `next` it already built. Key the snapshot on
the matcher and stable matching options, not the fresh descriptor.
Apply styles and children at render. No extra hook, store or preload
policy. Across the same four item switches, all active variants matched
and rendered two Links per switch; no opt-in matched and rendered zero.
All twelve href projections remained. These are counts, not timings.

In production React/jsdom, hoisting one behavior across two destinations
selected only the right item. Fresh equal inline options with stable
children and callbacks skipped renders and location builds. A new
callback is a new rule. Seven changes of matcher, style or mode at fixed
href kept the anchor, ref and one preload subscription. Both full custom
imports agreed on inactive server markup, class, child and
`aria-current="location"` after hash hydration. The old custom host
still received its own `active` prop. During a pending navigation, the
shared rule, href, focus preload and click each followed the staying or
departing Link's displayed location.

#### Navigation-object adoption

**Don't count the whole navigation-object saving.** The raw cut survives
when a menu pulls active code back in, but assumes React's default shallow
comparison is sufficient. Source maps drop the router key
set (278 B), prop filter (122 B) and custom comparator (253 B), but add a
host copy (104 B) and change shared code. Plain-only drops matching
(257 B), state props (283 B), render children (113 B) and hash handling
(94 B). These attributions aren't net savings.

Each Link projects its immutable input onto its own displayed location.
Equal search and params can reuse that projection; sharing the input must
never share `_fromLocation`. Keep destination stabilization. In a production
jsdom probe, two Links sharing one frozen relative `linkOptions` object
during a pending navigation kept `/a?x=one-next` in the departing route
and `/b?x=two-next` in the layout for href, focus preload and click. The
menu changed its active announcement and render child.

For ten products with hoisted intent, mounting called `buildLocation`,
`stringifySearch`, insertion setup and activation setup ten times each.
Changing one label with fresh JSX rendered all ten Links but repeated
**none** of those calls, even with fresh `navigation` and `search: { item }`.
With stable children, stable navigation skipped all ten renders; fresh
navigation skipped none. These are counters, not allocation or timing
measurements.
The simpler split alone had single-process update minima of
[21.5 → 20.0 µs hoisted](https://app.codspeed.io/TanStack/router/runs/6b23dab0ecaf83ab38d1b9eb)
and [24.1 → 22.2 µs inline](https://app.codspeed.io/TanStack/router/runs/6b23dacd574f9d6e7f4613a1).
Neither measures the navigation-object change.

**Keep the render bailout.** With stable text children and fresh equal
navigation objects, median update time rose from 8.8–9.6 to 21.7–22.5 µs
per ten products vs the supported plan Link: **+142.8% [95% interval
+131.5%, +154.7%]** across four processes. A stable preload plan alone
doesn't help. Hoisting the whole input removes the large gap but isn't a
transparent migration for inline destinations.

**Keep the guarded object as a v2 alternative, not the default.** It
separates reusable destinations from host props without a router key
filter. The tradeoff is a changed JSX API and a second equality policy.
The first guard compared search and params by value. The second added
`activeProps`, `inactiveProps` and `activeOptions` by value **only in
NavLink**. Both keep history state, masks, plans and host props opaque.
The 250 B aim prioritizes structural changes; it isn't a cutoff.

| Guarded object vs flat split                 | Initial raw / Brotli / gzip |         All chunks |
| -------------------------------------------- | --------------------------: | -----------------: |
| v2 plain, prepared                           |           −237 / −114 / −53 |  −237 / −124 / −58 |
| v2 plain, off                                |            −237 / −76 / −62 |   −237 / −89 / −60 |
| v2 plain + NavLink, menu                     |            −224 / −46 / −73 |   −224 / −41 / −70 |
| v1 plain + NavLink, menu                     |          +430 / +175 / +144 | +430 / +172 / +141 |
| v1 plain + legacy, mixed                     |           +411 / +48 / +137 |  +411 / +52 / +134 |
| v1 old Link only, off                        |              +30 / +38 / +6 |     +30 / +41 / +8 |
| With NavLink guard: v2 plain, prepared       |           −225 / −109 / −45 |  −225 / −109 / −41 |
| With NavLink guard: v2 plain, off            |            −225 / −70 / −50 |   −225 / −71 / −50 |
| With NavLink guard: v2 plain + NavLink, menu |            −87 / −107 / −26 |    −87 / −93 / −24 |
| With NavLink guard: v1 plain + NavLink, menu |          +555 / +220 / +181 | +555 / +227 / +174 |
| With NavLink guard: v1 plain + legacy, mixed |          +423 / +222 / +143 | +423 / +221 / +141 |
| With NavLink guard: v1 old Link only, off    |              +30 / +38 / +6 |     +30 / +41 / +8 |

The first guard restored the product bailout, but two parent updates
with equal inline active options and props rendered the custom menu link
twice instead of zero times. The NavLink guard matched flat behavior:
no render for equal replacements, one each for a changed active class,
`includeHash` switching the link inactive and a changed inactive class.
The render child and `aria-current` followed each change. Cyclic host and
history values stayed opaque. The plain v2 object build retained neither
the active prop names nor matching; the shared comparator still paid 12 B
for the extension point.

In the matched ten-link catalog, stable text and fresh equal search
isolate the product bailout. The menu stress case adds fresh equal
`activeProps` and `activeOptions` to **all ten** links; it isn't the
one-menu-link bundle fixture. Percent time changes below use four
order-balanced CodSpeed processes per variant, rounded walltime minima
and paired 95% log-ratio intervals. A/A here is **flat vs flat**.

| Object variant and update         |           vs flat split |            Flat A/A |
| --------------------------------- | ----------------------: | ------------------: |
| Search/params guard, fresh search |      +8.6 [+5.1, +12.3] |   +1.3 [−1.5, +4.1] |
| Same, hoisted destination         |       −2.0 [−3.1, −0.8] |    0.0 [−3.3, +3.4] |
| Same, fresh JSX                   |       +1.9 [−3.0, +7.1] |    0.0 [−2.6, +2.6] |
| Same, inline menu                 | +117.7 [+109.8, +126.0] |   −0.8 [−2.4, +0.8] |
| NavLink guard, fresh search       |      +9.1 [−0.1, +19.2] | +0.3 [−10.0, +11.8] |
| NavLink guard, inline menu        |      +6.9 [+2.3, +11.8] |   −1.8 [−4.3, +0.6] |

The first guard ([1](https://app.codspeed.io/TanStack/router/runs/6b23f0ba02261ded3835a98c),
[2](https://app.codspeed.io/TanStack/router/runs/6b23f125c2c355f1a9f45ce5),
[3](https://app.codspeed.io/TanStack/router/runs/6b23f192c2c355f1a9f45cf7),
[4](https://app.codspeed.io/TanStack/router/runs/6b23f201c2c355f1a9f45cff))
also gave +0.8% [−0.5, +2.1] on mount and +0.3% [−0.8, +1.3] on churn.
The NavLink guard ([1](https://app.codspeed.io/TanStack/router/runs/6b23f28402261ded3835a9ce),
[2](https://app.codspeed.io/TanStack/router/runs/6b23f2b4c4647148a5f341fc),
[3](https://app.codspeed.io/TanStack/router/runs/6b23f2e5f881895049f7dfbd),
[4](https://app.codspeed.io/TanStack/router/runs/6b23f313f881895049f7dfca))
removed the large menu penalty but still cost about 0.4–1 µs per ten
links vs flat. Prefer flat for migration: it keeps familiar call sites
and avoids the mixed-app growth. Revisit the object if its host boundary
is valuable independently of size.

**Reference-only object and legacy controls.** Separate production builds of the [catalog](benchmarks/client-nav/link-performance/catalog.bench.ts)
ran in React/jsdom. Each group used four fresh, order-balanced local
CodSpeed processes. Below are approximate percent changes in **time** from
the reported minima (rounded to 0.1 µs), with 95% Student-t intervals on
within-process log ratios. The median cross-check above uses the same
four processes, not individual rounds. A/A compares independent imports
of main `f116a075d0`. Small differences near A/A aren't adoption evidence.

| Candidate and workload               | vs supported `2f2ab3ea66` |                 vs main |          Main A/A |
| ------------------------------------ | ------------------------: | ----------------------: | ----------------: |
| v2 plain, mount                      |         −2.5 [−4.1, −0.8] |       +0.7 [−0.9, +2.4] | +0.1 [−0.5, +0.7] |
| v2 plain, fresh JSX update           |         −2.2 [−8.4, +4.3] |       −5.0 [−9.0, −0.7] | −0.1 [−3.0, +2.8] |
| v2 plain, five-row churn             |         −0.8 [−1.6, +0.1] |       +0.2 [−0.5, +1.0] | −0.7 [−2.1, +0.8] |
| v2 plain, stable text, fresh input   |   +145.1 [+135.1, +155.4] | +145.7 [+140.1, +151.4] | −0.3 [−1.2, +0.7] |
| v2 plain, stable text, hoisted input |         +3.1 [−0.9, +7.3] |       +4.1 [−0.2, +8.5] | +0.3 [−1.6, +2.3] |
| v1 old, off / mount                  |         −2.0 [−2.5, −1.4] |       −1.1 [−2.5, +0.3] | −0.4 [−2.3, +1.6] |
| v1 old, off / update                 |         −4.6 [−9.5, +0.5] |      −7.8 [−12.2, −3.2] | +1.0 [−1.3, +3.2] |
| v1 old, off / churn                  |         −3.1 [−4.0, −2.3] |       −2.4 [−3.3, −1.5] | −0.7 [−1.1, −0.2] |
| v1 old, intent / mount               |          −2.0 [−3.9, 0.0] |       −1.2 [−1.8, −0.6] | −0.4 [−1.2, +0.4] |
| v1 old, intent / update              |         −5.2 [−6.4, −3.9] |     −10.2 [−13.3, −7.1] | +1.7 [−4.4, +8.1] |
| v1 old, intent / churn               |         −3.3 [−4.8, −1.7] |       −2.8 [−3.8, −1.7] |  0.0 [−1.8, +1.8] |

- **v2** ([1](https://app.codspeed.io/TanStack/router/runs/6b23e650574f9d6e7f461596),
  [2](https://app.codspeed.io/TanStack/router/runs/6b23e76ee695a1faf1ef7116),
  [3](https://app.codspeed.io/TanStack/router/runs/6b23e7c5e695a1faf1ef7127),
  [4](https://app.codspeed.io/TanStack/router/runs/6b23e8e1e695a1faf1ef7164)):
  unguarded navigation object and no active matching vs supported flat
  props, both with a hoisted 50 ms intent plan. Main uses string intent.
  Stable-text updates toggle a parent attribute rather than a product label.
- **v1** ([1](https://app.codspeed.io/TanStack/router/runs/6b23e6b2574f9d6e7f4615a6),
  [2](https://app.codspeed.io/TanStack/router/runs/6b23e714f881895049f7de76),
  [3](https://app.codspeed.io/TanStack/router/runs/6b23e827e695a1faf1ef7141),
  [4](https://app.codspeed.io/TanStack/router/runs/6b23e88ae695a1faf1ef7150)):
  the same split's old component with active tracking, no plan imports or
  plan effects. All arms use `false` or string intent. This isolates old
  users from opt-in code; it doesn't measure a mixed tree.

**Custom hosts.** A separate SSR build and browser build hydrated seven
anchors in jsdom without replacing nodes or reporting recoverable errors.
A prototype factory bound `forwardRef` hosts to either variant. The plain
host received no router props. The menu kept its current-page announcement,
merged class/style and render child; hash selection changed after hydration.
Disabled and external links, canceled focus and click, successful preload
and navigation, cyclic host props and ref cleanup passed. This isn't a
browser or assistive-technology check, or a change to `createLink`.

#### Other independent cuts

These compare against the additive implementation. The
data-only rows compare `dataPlan(any(hover(), focus()))` with the same
group in `preloadPlan({ data })`. The hydration rows use the TanStack Start
deferred-hydration fixture with `when={visible()}`.

| Change                                |            Initial |           All chunks |
| ------------------------------------- | -----------------: | -------------------: |
| Data-only constructor                 | −629 / −252 / −225 |   −629 / −257 / −226 |
| Same, plus legacy Link                | −629 / −261 / −219 |   −629 / −264 / −221 |
| Same, plus separate general code plan |   +133 / +68 / +32 |     +133 / +74 / +35 |
| Opt-in prefetch adapter, no prefetch  | −432 / −325 / −154 | −1,351 / −668 / −516 |
| Adapter with idle prefetch            |       0 / +147 / 0 |      −53 / +114 / +1 |
| Adapter with idle or hover prefetch   |       0 / −75 / −1 |       −53 / −71 / −6 |
| Generic React binder only, prepared   |   −288 / −36 / −95 |     −288 / −36 / −94 |
| Generic React binder only, mixed      |   −283 / −70 / −89 |     −283 / −66 / −88 |
| Generic React binder only, off        |          0 / 0 / 0 |            0 / 0 / 0 |

- **Data:** a separate constructor keeps group flattening, deduplication
  and the same `LinkPlan` lifetime but never references `warmCode`. It
  doesn't suppress JS required by a full preload. Test equivalent waits,
  cancellation and SSR before adding another API.
- **Hydrate:** direct `_s` dispatch alone saves 432 / 193 / 153 initially
  and 1,418 / 563 / 542 overall but drops raw shared-trigger support.
  Instead, `prefetch={prefetchOn(idle())}` could own native binding and
  equality. Keep `VisibleFallback` and stop prefetch on hydration. Without
  prefetch the lazy boundary shrank from 2,809 to 1,890 B; the other lazy
  chunk stayed 127 B. With idle, Brotli grew despite unchanged initial raw
  and gzip. This changes the experimental contract; don't silently ignore
  raw triggers or restart equivalent waits.
- **Binding:** retain React cancellation and early focus, but use a
  controller for every leaf. [One paired run](https://app.codspeed.io/TanStack/router/runs/6b23da93574f9d6e7f461398)
  showed no speedup: mount 125.0 → 126.0 µs, churn 93.8 → 95.6 µs,
  focus 28.1 → 28.7 µs (medians). Keep direct dispatch for now. Native
  listeners alone can fire before React cancellation or miss ref focus.

### Link experiment ledger

**Baseline:** `f116a075d0` (main), `722649e200` (pre-optimization PR).
`12d25887bf` adds tests and the [ten-product catalog](benchmarks/client-nav/README.md#paired-link-catalog-codspeed-walltime)
without changing production JS. Each screen below is a local CodSpeed
walltime minimum, not a confidence interval. Compare within runs where
possible. The prepared and inline arms do the work of legacy intent with
a 50 ms delay. Churn replaces five rows; update changes one label and
passes fresh JSX to all ten. A smaller time is better.
The [CI simulation comparison](https://app.codspeed.io/TanStack/router/runs/compare/6b22c037417f8fb0ffc88dca..6b23a1c3fb71a8912bfd7a93)
flags different hardware for all three React Link cases. Use its profiles
to choose experiments, not to quantify gains.

The [repeat at `254dbe03c9`](https://app.codspeed.io/TanStack/router/runs/compare/6b22c037417f8fb0ffc88dca..6b23d7eaecaf83ab38d1b9ba)
still flags mount, intent mount and churn. Simulated `useLinkProps` time
rose 36.6 → 41.4, 37.6 → 42.7 and 61.1 → 71.1 ms respectively, including
extra layout effect work even without plans. Hardware differed and simulation
excluded dominant system calls. Don't dismiss this as noise or infer a
walltime percentage. The other flags were unchanged `trimPathRight` in
cold optional matching and two Vue SSR memory peaks; the allocation
profiles don't establish a preload cause.

The [docs-only `12b70b1d29` run](https://app.codspeed.io/TanStack/router/runs/6b23e0ef992cee02cc327d13)
still flagged all three React cases and both Vue memory peaks. The local
split experiments above don't change the implementation under CI.

#### Legacy hook diagnosis and the future Link matrix

The [next CI run](https://app.codspeed.io/TanStack/router/runs/compare/6b22c037417f8fb0ffc88dca..6b24038b20b71081150e511e)
again flagged React mount, intent mount and churn at `a97698c182`, this
time with software differences but no hardware warning for those cases.
To isolate plan setup, run the same three CI workloads under local
CodSpeed walltime. Five position-balanced blocks each ran main twice,
the additive PR, the **old export** of the composable one-Link prototype,
and the additive PR with only the two plan layout effects and insertion
effect removed. The last arm is diagnostic only: it cannot handle plans.

| Process medians, change in time [paired 95% interval] |       Default mount |        Intent mount |               Churn |
| ----------------------------------------------------- | ------------------: | ------------------: | ------------------: |
| Old export vs additive                                |  −5.7% [−8.4, −3.1] | −5.1% [−10.5, +0.7] | −7.0% [−12.1, −1.6] |
| Old export vs main                                    |  +0.8% [−2.8, +4.6] | −4.7% [−13.1, +4.5] |  −2.9% [−6.3, +0.7] |
| Main A/A                                              |  +0.3% [−8.2, +9.6] | −4.4% [−10.1, +1.7] |  −1.2% [−5.7, +3.5] |
| Remove only plan hooks vs additive                    | −9.8% [−14.4, −5.0] | −6.0% [−10.1, −1.7] | −8.4% [−13.7, −2.7] |

The old export also had lower minima than additive in all 15 comparisons
([one block](https://app.codspeed.io/TanStack/router/runs/compare/6b240e980f8f9433d336a49f..6b240ec92b3189bc2e95ed4f)).
The results support keeping plan hooks off legacy consumers if we choose
a separate import. They don't show a consistent gain over main or prove
Linux simulation would pass. Never conditionally skip hooks on a Link
that can switch between strings and plans. This PR still ships the
additive implementation.

#### Future Link vs original Link

**Original Link** is the [unmodified public component on the PR base](https://github.com/TanStack/router/blob/f116a075d0904327097b9cd2d32f8038f5292069/packages/react-router/src/link.tsx).
**PR control** is the public Link on `ebcc73a956`, which also supports
preload plans. **Future Link** is the [private client component](packages/react-router/experimental/futureLink.tsx)
on that revision. The earlier split's old export isn't a baseline here.

**Local walltime, direct comparison.** With active matching enabled,
none of the six paired median intervals excluded zero. Skipping active
behavior reduced grid time by about a third, but also removed active
styling, current-page announcements and the active render child.

| Component and preload                                                                                 | Mount, ms | Churn, ms | Grid, ms |
| ----------------------------------------------------------------------------------------------------- | --------: | --------: | -------: |
| [Original, default](https://app.codspeed.io/TanStack/router/runs/6b2435fabab546670b4fc8b8)            |     3.088 |     4.837 |    1.826 |
| [Future, active](https://app.codspeed.io/TanStack/router/runs/6b24362fbab546670b4fc8cc)               |     2.827 |     4.564 |    1.787 |
| [Future, plain](https://app.codspeed.io/TanStack/router/runs/6b2436fcbab546670b4fc8ea)                |     2.843 |     4.031 |    1.226 |
| [Original, string intent](https://app.codspeed.io/TanStack/router/runs/6b243660bab546670b4fc8d8)      |     3.050 |     4.830 |    1.855 |
| [Future, active + intent plan](https://app.codspeed.io/TanStack/router/runs/6b24369be487980255f5692a) |     3.059 |     4.768 |    1.777 |
| [Future, intent plan only](https://app.codspeed.io/TanStack/router/runs/6b24376ac41917bd8b1ef07a)     |     2.982 |     4.527 |    1.187 |

| Time vs original with the same preload setting, % [95% interval] | 300-Link mount/unmount |    Seven-step churn |      Eight-step grid |
| ---------------------------------------------------------------- | ---------------------: | ------------------: | -------------------: |
| Active vs default                                                |     −8.5 [−18.0, +2.1] |  −5.6 [−12.2, +1.5] |  −2.1 [−15.9, +13.8] |
| Plain vs default (no tracking)                                   |     −7.9 [−22.4, +9.3] | −16.7 [−23.4, −9.3] | −32.9 [−42.6, −21.6] |
| Original default A/A                                             |     −5.9 [−14.4, +3.5] |  −5.2 [−11.9, +2.0] |   −3.5 [−13.3, +7.5] |
| Active + plan vs string intent                                   |     +0.3 [−9.4, +11.0] |   −1.3 [−6.1, +3.8] |   −4.2 [−14.1, +6.8] |
| Plan only vs string intent (no tracking)                         |      −2.2 [−8.1, +4.0] |  −6.3 [−16.4, +5.1] | −36.0 [−42.3, −29.0] |
| Original intent A/A                                              |     −2.7 [−10.7, +6.0] |   −1.3 [−5.2, +2.8] |    −2.9 [−7.6, +2.0] |

Four serialized CodSpeed blocks ran in two orders and their reverses.
Each used eight fresh processes: the six rows above plus a second copy
of each original configuration. Links in the first table show the first
block. Times are geometric means of process medians; intervals use
Student-t on four within-block log ratios, not thousands of individual
laps. Each worker verified the production app hash before importing it.
The original used `f116a075d0` React and core sources with the same
`ebcc73a956` scenario sources and timed loop as the candidate. Candidate
files matched the Nx outputs byte for byte. Both intent defaults used
50 ms. Focus and cancellation were checked before timing.

The active variants preserve the fixtures' matching options, not every
legacy feature: they hoist descriptors instead of building inline props
and only mark exact matches as current pages. These are whole-app
comparisons, not the cost of the matcher alone. A/A moved enough that
small differences are inconclusive, not evidence of equivalence.

**Production JS vs the original Link.** These isolated Vite builds use
the same generated split product fixture with one Link, not the timing
apps. For active rows both sides ask for exact matching and an
`active-link` class. For intent rows the original uses `'intent'` and
the candidate uses `preloadPlan({ data: intent({ delay: 50 }) })`.
The mixed menu adds an exact Home link with intent to a plain product
link with preload off. The original always tracks active state, even
without an explicit style. The plain and plan-only rows drop that work.

| Future client prototype vs `f116a075d0` | Initial Δ, raw / Brotli / gzip B | All chunks Δ, raw / Brotli / gzip B |
| --------------------------------------- | -------------------------------: | ----------------------------------: |
| v1 transition, plain                    |             +2,914 / +801 / +865 |                +2,914 / +808 / +866 |
| v1 transition, active                   |             +3,188 / +865 / +946 |                +3,188 / +867 / +949 |
| v1 transition, plan only                |         +5,889 / +1,655 / +1,963 |            +5,889 / +1,656 / +1,965 |
| v1 transition, active + plan            |         +6,163 / +1,727 / +2,052 |            +6,163 / +1,718 / +2,051 |
| v1 transition, mixed menu               |         +6,163 / +1,775 / +2,055 |            +6,163 / +1,787 / +2,054 |
| v2 standalone, plain                    |               −502 / −129 / −204 |                  −502 / −115 / −202 |
| v2 standalone, active                   |                  +114 / +18 / +5 |                     +114 / +21 / +6 |
| v2 standalone, plan only                |             +2,605 / +782 / +961 |                +2,605 / +789 / +962 |
| v2 standalone, active + plan            |           +3,228 / +996 / +1,158 |              +3,228 / +986 / +1,156 |
| v2 standalone, mixed menu               |           +3,228 / +995 / +1,153 |              +3,228 / +998 / +1,151 |

The v1 transition uses the actual benchmark adapter alongside the PR's
public Link. It doesn't estimate a refactored, integrated v1 component.
Removing route-bound Link fields alone saved 161 raw B; importing shared
helpers still retained the [public component initializer](packages/react-router/src/link.tsx#L860).
The standalone probe additionally let the unused `memo` and `forwardRef`
calls drop. Source maps and the disappearance of legacy viewport handling
confirmed the boundary. All three lazy chunks kept their raw sizes.
The prototype is client-only: these are not release sizes for a complete
v2 implementation. In particular, don't count the plain saving as a
like-for-like reduction or mistake the plan for just a string handler.

**Linux CI, simulated CPU ms per lap.** The [base and PR runs](https://app.codspeed.io/TanStack/router/runs/compare/6b22c037417f8fb0ffc88dca..6b2427c138dbc9c4ea3be012)
contain all twelve new cases on the PR, but the original intent worker
exists only for mount. Compare default with active and string intent with
active + plan. The future workers have new identities; these are side-by-side
readings, not CodSpeed regression verdicts on the new implementation.

| Workload | Original | Original intent | PR control | PR control, string intent | Future plain | Future active | Future intent | Future active + plan |
| -------- | -------: | --------------: | ---------: | ------------------------: | -----------: | ------------: | ------------: | -------------------: |
| Mount    |    186.3 |           201.4 |      195.3 |                     208.2 |        185.1 |         187.7 |         204.6 |                206.5 |
| Churn    |    276.1 |               — |      288.3 |                         — |        256.9 |         275.4 |         307.2 |                325.2 |
| Grid     |    103.5 |               — |      104.4 |                         — |         67.0 |         102.7 |          67.0 |                106.4 |

CodSpeed flagged the three PR control mount/churn rows against the
original and reported hardware and software differences. Don't compare
the 325.2 ms active + plan churn row to 276.1 ms as if both bound intent.
The local comparison includes that missing control.

The [matrix command](benchmarks/client-nav/README.md#react-link-matrix-in-codspeed-ci)
and [earlier single local screen](https://app.codspeed.io/TanStack/router/runs/6b241d8011b547f9d0c8ecc3)
compare two components on the **same revision**, not against main.
Against `a97698c182`, the private helper exports changed initial and all
JS by **0 / 0 / 0 B** (raw / Brotli / gzip) in all eight React Vite
probes. The full local runner was blocked by pnpm's `trustPolicy` check.

#### Supported lifecycle checkpoint

At `2f2ab3ea66`, compared with the PR before optimization,
constructing plans inline got faster. It is still slower than main's string
intent. None of the ordinary Link cases establishes a speedup over main.
Each row uses four order-balanced, fresh CodSpeed walltime processes.
Compare medians within each process, then use a paired 95% Student-t interval
on their log ratios. Positive means more time. A/A compares two independent
copies of main in the same process.

| Ten products          | Time vs main [95% CI]   | Main A/A [95% CI]      |
| --------------------- | ----------------------- | ---------------------- |
| Disabled update       | −0.15% [−4.08, +3.95]   | −0.16% [−6.15, +6.21]  |
| String intent update  | −1.76% [−5.62, +2.27]   | +2.95% [−2.04, +8.20]  |
| Hoisted intent update | −0.40% [−1.60, +0.82]   | +2.95% [−2.04, +8.20]  |
| Disabled churn        | +0.57% [−0.11, +1.26]   | +0.05% [−2.02, +2.15]  |
| Inline intent update  | +12.36% [+3.79, +21.63] | −0.13% [−9.79, +10.56] |

The ordinary catalog runs ([1](https://app.codspeed.io/TanStack/router/runs/6b23ce9d614336a629ee040f),
[2](https://app.codspeed.io/TanStack/router/runs/6b23cef4614336a629ee0418),
[3](https://app.codspeed.io/TanStack/router/runs/6b23cf4b614336a629ee041e),
[4](https://app.codspeed.io/TanStack/router/runs/6b23cfa2614336a629ee042b))
also measured disabled churn with the opt-in graph loaded: +0.86%
[+0.13, +1.60], smaller than the A/A interval. The inline comparison
against the prior PR was **−13.20% [−15.62, −10.71]**. Median µs for
prior → candidate: [30.916 → 27.375](https://app.codspeed.io/TanStack/router/runs/6b23ce62ecaf83ab38d1b905),
[30.250 → 26.291](https://app.codspeed.io/TanStack/router/runs/6b23ceb92bbf14fe37344283),
[30.084 → 26.166](https://app.codspeed.io/TanStack/router/runs/6b23cf102bbf14fe37344299),
[29.875 → 25.333](https://app.codspeed.io/TanStack/router/runs/6b23cf66614336a629ee0424).
Individual inline results had 28,819–41,640 rounds with 4–16% IQR outliers.
These are local React/jsdom updates, not browser paint or GC measurements.
In a [single combined-plan screen](https://app.codspeed.io/TanStack/router/runs/compare/6b2394c852a037645e77c943..6b23cfd42bbf14fe373442b8)
the prepared and idle dispatch minima improved, while inline was unchanged.

**Production size at that checkpoint.** Changes vs `722649e200` in
minified bytes, raw / Brotli / gzip. All chunks include initial. The
20-scenario Nx build changed no Solid or Vue fixture. No split product
chunk moved; all three remained 140, 53 and 118 raw bytes.

| React fixture              | Initial            | All chunks         |
| -------------------------- | ------------------ | ------------------ |
| Router minimal             | +341 / +108 / +112 | +341 / +111 / +115 |
| Router full                | +341 / +159 / +113 | +341 / +194 / +113 |
| Split Link, disabled       | +341 / +125 / +110 | +341 / +138 / +108 |
| Split Link, prepared       | +717 / +311 / +244 | +717 / +314 / +242 |
| Start minimal              | +341 / +8 / +110   | +341 / +2 / +112   |
| Start full                 | +341 / +154 / +99  | +341 / +151 / +99  |
| Start query integration    | +341 / +162 / +113 | +341 / +164 / +114 |
| Start deferred hydration   | +341 / +129 / +104 | +341 / +105 / +111 |
| Start Rsbuild minimal      | +337 / +160 / +123 | +337 / +160 / +123 |
| Start Rsbuild minimal IIFE | +337 / +109 / +121 | +337 / +109 / +121 |
| Start Rsbuild full         | +337 / +55 / +117  | +337 / +55 / +117  |

Leave-one-out builds attribute +147 raw bytes to explicit destination
fields, +52 to native JSX, +36 to the children bailout and +22 to the
indexed stable-values loop. Together these avoid copying arbitrary
props, a second anchor props copy in React 19, scanning props after a
child change and comparing initial values to themselves. These costs
are shared, not the cost of importing a trigger. Committed activation
and event dispatch account for the remaining +84 minimal / +460 prepared
on both graphs. Compressed contributions aren't additive.

| Trial                                                                                                                      | Evidence                                                                                                                                                                                                                                                                                                                                 | Decision                                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fixed destination fields, early child comparison and keyless native JSX                                                    | [Legacy mount and churn vs main](https://app.codspeed.io/TanStack/router/runs/compare/6b23927b38091287716ce62b..6b2397c0b95aefcc85b01ee0): intent mount 2.3 → 2.2 ms, two others unchanged.                                                                                                                                              | Candidate, not an isolated win for each edit. Keep `createElement` for custom hosts and state keys.                                                                                                                                            |
| Prepare operations, reuse single-leaf events and avoid a controller per direct event binding, on top of the render changes | [PR → candidate](https://app.codspeed.io/TanStack/router/runs/compare/6b23a4aafb71a8912bfd7ad2..6b23a556fb71a8912bfd7aed): prepared churn 87.5 → 80.6 µs, update 23.1 → 22.2 µs; [inline update](https://app.codspeed.io/TanStack/router/runs/compare/6b23a4befb71a8912bfd7ad6..6b23a5715fe86a61361654f5) 28.7 → 23.9 µs.                | Promising vs PR, **not faster than main** (80.2, 21.5 and 21.1 µs respectively). [Combined idle + hover and idle dispatch](https://app.codspeed.io/TanStack/router/runs/compare/6b2394c852a037645e77c943..6b23a5ee5336daa6e4b3cd2f) unchanged. |
| Skip equivalent step reconciliation or branch around legacy handlers                                                       | [Equivalent steps](https://app.codspeed.io/TanStack/router/runs/6b239e935336daa6e4b3cc2e) did not reliably improve inline update. [Handler guards](https://app.codspeed.io/TanStack/router/runs/6b23a22bfb71a8912bfd7aa2) added 73 raw bytes to minimal.                                                                                 | Reverted both.                                                                                                                                                                                                                                 |
| Omit unused native refs                                                                                                    | [Intent mount](https://app.codspeed.io/TanStack/router/runs/compare/6b23a5bd5336daa6e4b3cd2a..6b23a72b5336daa6e4b3cd69) 2.3 → 2.5 ms vs previous screen, +35 raw bytes to minimal.                                                                                                                                                       | Reverted.                                                                                                                                                                                                                                      |
| Fold stable values into one Link ref                                                                                       | [All three CI-shaped cases](https://app.codspeed.io/TanStack/router/runs/compare/6b23927b38091287716ce62b..6b23ae74fb71a8912bfd7b83) unchanged vs main; [disabled update](https://app.codspeed.io/TanStack/router/runs/6b23aeb45fe86a613616558c) 18.5 → 19.1 µs, +19 raw bytes vs two refs.                                              | Reverted.                                                                                                                                                                                                                                      |
| Track arbitrary host element changes                                                                                       | A local keyed-anchor reproduction showed a child can replace its element without a Link render.                                                                                                                                                                                                                                          | Out of scope: keep a stable host or remount the Link. Don't charge every Link for independent host mutations.                                                                                                                                  |
| Move legacy callback refresh into layout or run a new handler only if its plan is already committed                        | Old passive waits can see new destinations; a ref focusing the same anchor during a plan change loses the event.                                                                                                                                                                                                                         | Reject. Keep legacy refresh passive and prevent synchronous user callbacks from reviving superseded bindings.                                                                                                                                  |
| Experimental host lifecycle on top of the prepared steps                                                                   | [CI-shaped default mount](https://app.codspeed.io/TanStack/router/runs/compare/6b23927b38091287716ce62b..6b23b32e5fe86a6136165606) 2.2 → 2.3 ms, other two unchanged. [Inline update](https://app.codspeed.io/TanStack/router/runs/6b23b3445fe86a613616560a) 20.8 → 23.5 µs vs main.                                                     | Superseded control for the next screens, not a win.                                                                                                                                                                                            |
| Reuse last built-in delay per factory and weakly cache data plans by leaf                                                  | [Equal delays](https://app.codspeed.io/TanStack/router/runs/compare/6b23b3e25336daa6e4b3cedf..6b23b3f55336daa6e4b3cee3) 24.3 → 22.5 µs vs corrected control (main 21.1). [Alternating 60/50 ms rows](https://app.codspeed.io/TanStack/router/runs/compare/6b23b41d71ec27bc74c2bdee..6b23b40b71ec27bc74c2bde8) 24.5 → 25.0 µs, unchanged. | Reject this representation: +229 raw bytes combined, no benefit on misses.                                                                                                                                                                     |
| Guard function props during collection; separately skip unused legacy callbacks                                            | [Fused guards](https://app.codspeed.io/TanStack/router/runs/6b23b46d71ec27bc74c2be01) and [lazy callbacks](https://app.codspeed.io/TanStack/router/runs/6b23b48e71ec27bc74c2be07) each improved legacy intent vs main, but disabled updates cost 19.9 vs 18.6 and 19.0 vs 18.4 µs; +165 and +38 raw bytes minimal.                       | Reject both.                                                                                                                                                                                                                                   |
| Remove only the commit hook on no-plan workloads; separately keep the hook with a fixed-length inactive dependency         | [Diagnostic removal](https://app.codspeed.io/TanStack/router/runs/compare/6b23b32e5fe86a6136165606..6b23b4cf71ec27bc74c2be11) restored main's 2.2 ms default mount and 3.7 ms churn. [No-op guard](https://app.codspeed.io/TanStack/router/runs/compare/6b23927b38091287716ce62b..6b23b5005fe86a613616562d) had 4.0 ms churn.            | Never omit the hook: plans must follow the attached element. Guard alone is not a solution.                                                                                                                                                    |
| Isolate legacy passive dependencies from plan identity; separately skip the single data leaf's map                         | [Legacy-only dependency](https://app.codspeed.io/TanStack/router/runs/compare/6b23b3e25336daa6e4b3cedf..6b23b5145fe86a6136165632) 24.3 → 24.4 µs inline, +14 raw B minimal. [Direct step](https://app.codspeed.io/TanStack/router/runs/6b23b52c5fe86a6136165636) 23.7 µs vs main 20.6, +80 B combined.                                   | Neither explains the inline gap. Reject both standalone edits.                                                                                                                                                                                 |
| Assign each legacy handler by name                                                                                         | [Update](https://app.codspeed.io/TanStack/router/runs/6b23b54c5fe86a6136165639): disabled 17.8 → 18.2, intent 21.6 → 20.1, prepared 21.0 µs vs main.                                                                                                                                                                                     | Reject: duplicates guards for +207 raw B minimal.                                                                                                                                                                                              |
| Memoize event handlers; separately narrow both layout and legacy effects                                                   | [Memo](https://app.codspeed.io/TanStack/router/runs/compare/6b23b56f5fe86a613616563d..6b23b58e71ec27bc74c2be2b) only shifted the control (+137 raw B minimal). [Narrow effects](https://app.codspeed.io/TanStack/router/runs/6b23b5b15fe86a6136165649) 18.0 vs 17.9 µs disabled, 22.0 vs 22.1 prepared (+58 B).                          | Neither justifies the extra state or branching.                                                                                                                                                                                                |
| Replace spread and map with literals; separately keep a last-plan slot                                                     | [Literals](https://app.codspeed.io/TanStack/router/runs/6b23b5c671ec27bc74c2be2f) 24.3 µs inline. [Slot](https://app.codspeed.io/TanStack/router/runs/6b23b5db5fe86a6136165652) 22.3 vs 20.9 on main, [plus handler memo](https://app.codspeed.io/TanStack/router/runs/6b23b5ef5fe86a6136165656) 21.7 vs 21.2.                           | Reject. A strong slot can retain a user-supplied copy of a built-in leaf, and the combined approach adds 316 raw bytes to the opt-in fixture.                                                                                                  |

**Supported-path screens.** These use the prepared steps with the PR's
original layout effects, without the experimental host replacement logic.

- A1: [Fixed tuple instead of a rest array](https://app.codspeed.io/TanStack/router/runs/compare/6b23bd545336daa6e4b3d00f..6b23bdb95fe86a61361656d1):
  legacy intent update 20.4 → 21.5 µs, +40 raw bytes minimal. Reject.
- A2: [Resolve only selected state props](https://app.codspeed.io/TanStack/router/runs/compare/6b23bd545336daa6e4b3d00f..6b23bd775fe86a61361656c0):
  no candidate gain, +23 raw bytes minimal. [Skip redundant native target](https://app.codspeed.io/TanStack/router/runs/compare/6b23bd545336daa6e4b3d00f..6b23bd975336daa6e4b3d01f):
  disabled, string and prepared updates all slower, +16 raw bytes. Reject.
- N1: [Copy bindings only on the first divergent step](https://app.codspeed.io/TanStack/router/runs/compare/6b23bdce5fe86a61361656d8..6b23bde35336daa6e4b3d021):
  no change on inline updates, +226 raw bytes combined. Reject.
- Static decisions, not measurements: the `createLink` wrapper isn't in
  the native catalog (A3). A host can detach without a replacement (O1).
  Whole-plan disposal resets unrelated waits (O2). Dispatching only
  already-committed plans loses autofocus (N5); deferring setup until the
  event just moves work onto first focus. Legacy mouse, synthetic pointer
  and native hydration events have distinct timing and cancellation (M1–4).

**Identity vs construction (G1/G5).** In [forward](https://app.codspeed.io/TanStack/router/runs/6b23c089614336a629ee02ca)
and [reverse](https://app.codspeed.io/TanStack/router/runs/6b23c0af72821fad4fd714e5)
order, median µs per ten-Link update: main 22.250/23.209, then on the
same candidate graph string intent 22.834/22.083, hoisted 23.166/24.042,
alternating equivalent prebuilt plans 24.750/26.833, inline 26.500/27.375.
The alternating case changes identity without constructing plans during timing.
Investigate work caused by identity changes, not just construction. Two processes,
no A/A; this trial's first-layout gate failed to reactivate early ref focus on
Suspense reveal. It's a lead, not an attribution or a shipping result.

**Committed activation screens.** Only focus can install bindings before
layout. Each run below is one fresh process, not a confidence estimate.
For ten Links the [control](https://app.codspeed.io/TanStack/router/runs/6b23cc7a2bbf14fe37344249)
medians were 27.333 µs alternating and 27.250 inline.

- [A4](https://app.codspeed.io/TanStack/router/runs/compare/6b23cc7a2bbf14fe37344249..6b23cc9a2bbf14fe3734424e):
  memoize one direct event by operation, factory and delay before both
  effects and event composition; keep all other plans by identity.
  Medians fell to 25.375 and 24.708 µs. [Disabled, legacy and hoisted](https://app.codspeed.io/TanStack/router/runs/compare/6b23ccba2bbf14fe37344253..6b23ccdbecaf83ab38d1b8d9)
  had no clear improvement. The extra hook and access to plan internals
  cost every Link: minimal +146 / +103 / +70 bytes initially, +146 / +107 / +71
  overall; combined +151 / +137 / +59 and +151 / +127 / +57 respectively
  (raw / Brotli / gzip). Keep as a lead, not the default implementation.
- [A4 without a memo hook](https://app.codspeed.io/TanStack/router/runs/compare/6b23cc7a2bbf14fe37344249..6b23d27decaf83ab38d1b94a):
  use those three dependencies directly on both effects, still tracking
  the destination. Medians 24.542 and 24.667 µs. The same-graph legacy
  minimum rose from 20.7 to 21.5 µs, without a clear change in the
  [ordinary catalog](https://app.codspeed.io/TanStack/router/runs/compare/6b23ccba2bbf14fe37344253..6b23d2a02bbf14fe37344318).
  Minimal +130 / +93 / +72 initially, +130 / +93 / +74 overall; combined
  +141 / +131 / +61 and +141 / +123 / +61. Reject making React inspect
  private steps. Serializing arbitrary options would duplicate equivalence
  rules and cannot encode callback identity. Caching every delay would
  retain unbounded keys; the bounded cache already missed on alternating rows.
- [F1](https://app.codspeed.io/TanStack/router/runs/compare/6b23cc7a2bbf14fe37344249..6b23cd052bbf14fe3734425c):
  flat partition plus indexed traversal, with the operation stored only on
  each mounted binding. Medians 27.125 and 27.250 µs. [Prepared update](https://app.codspeed.io/TanStack/router/runs/compare/6b23ccba2bbf14fe37344253..6b23cd25ecaf83ab38d1b8e3)
  minimum dropped 22.2 → 20.9 µs, but the unchanged disabled control also
  moved 17.8 → 18.5. Minimal unchanged, combined −8 / −19 / −9 bytes
  initially and −8 / −30 / −12 overall. Fewer source objects did not
  establish a construction-time win. Local walltime has no GC attribution.

**Repeat check on the earlier experimental host lifecycle.** Four fresh processes,
balanced for order. Each cell is a CodSpeed median in µs for one ten-row
update. Use one log ratio per process (paired Student-t 95% interval, 3 df),
not the 27,924–41,933 timing rounds as independent experiments.

| Run                                                                        |   Main | Main control | PR inline | Candidate inline |
| -------------------------------------------------------------------------- | -----: | -----------: | --------: | ---------------: |
| [1](https://app.codspeed.io/TanStack/router/runs/6b23b82d5336daa6e4b3cf35) | 22.917 |       22.833 |    30.208 |           25.833 |
| [2](https://app.codspeed.io/TanStack/router/runs/6b23b84871ec27bc74c2be5c) | 23.583 |       22.584 |    29.583 |           24.833 |
| [3](https://app.codspeed.io/TanStack/router/runs/6b23b86471ec27bc74c2be5e) | 22.625 |       22.000 |    30.000 |           25.000 |
| [4](https://app.codspeed.io/TanStack/router/runs/6b23b8815336daa6e4b3cf3c) | 22.750 |       22.459 |    29.542 |           24.541 |

The candidate took 16.0% less time than the PR (−17.8% to −14.3%),
but 9.1% more than main (+4.1% to +14.3%). Main vs itself: −2.2%
(−4.8% to +0.6%). These intervals describe this machine and workload;
they don't establish click-to-paint latency.

**Byte probes, not release measurements.** The initial static-step screen
vs `722649e200` added 245 / 69 / 74 bytes to minimal and 626 / 235 / 205
to the combined fixture (raw / Brotli / gzip); across all chunks,
245 / 73 / 77 and 626 / 239 / 201. A fixture-only data builder omitting
the code operation removed 891 / 282 / 334 initially and 891 / 282 / 338
overall versus general `data: intent()`. That is an upper bound, not a
shipped split. Subscription setup and cleanup still remained.

The [CI mount profile](https://app.codspeed.io/TanStack/router/runs/6b23a1c3fb71a8912bfd7a93?uri=benchmarks%2Fclient-nav%2Fscenarios%2Flink-mount%2Freact%2Fspeed.bench.ts%3A%3Aclient-link-mount%3A%3Aclient-link-mount%2520loop%2520%28react%29&runnerMode=Simulation)
also points to query encoding, a separate concern already explored in
[#8426](https://github.com/TanStack/router/pull/8426).

### Earlier experiments

**Historical rendering cost.** [Paired ten-product catalog](benchmarks/client-nav/README.md#paired-link-catalog-codspeed-walltime),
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

**Historical [production JS](benchmarks/bundle-size/README.md)**, `3eee8e97cb` minus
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

**Deferred:** Revisit retired bindings after HMR, arbitrary event replay and
[`never()` after client navigation](https://github.com/TanStack/router/issues/8668)
separately. The latter should render children normally on client navigation.
Keep all new APIs and input forms marked experimental.
