# Shared triggers for Link and Hydrate (experimental proposal)

> **Experimental:** All new APIs and input forms below are subject to change.
> Existing Link behavior, `router.preloadRoute` and ordinary `lazyFn` calls
> keep their current status. This checkout implements the React version,
> including `createLink` and TanStack Start hydration. Solid, Vue, a v2
> migration and the optional view cache are follow-up work.

## Warm code on idle, preload the route on hover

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

**`code` imports modules without calling loaders. `data` does today's full
`router.preloadRoute`, including missing code.** The schedules are independent;
the work overlaps. There is no data-only pipeline, and a loader never has to
wait for unrelated UI imports.

Keep one backward-compatible Link in v1; make every
strategy an opt-in factory in v2. Share trigger descriptions with Hydrate,
not their subscriptions, the work they initiate or their lifetimes.

| What happens first? | Work started                                                                                                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser idle        | For every match (root, products layout, detail), import lazy route definitions, split loaders and normal/pending components. No `beforeLoad` or loader calls. Hover then runs the data path using the warmed modules, joining any loader import still in flight without waiting for UI. |
| Hover               | Start a full preload now. After the usual guards, start eligible loaders and route chunks concurrently. A cold split loader imports its own module before execution. Don't wait for idle or click to start UI imports. Later idle can reuse loaded modules.                             |
| Focus or touch      | `hover()` ignores both, including touch-generated mouse events. Use `intent()` instead to include keyboard focus and touch.                                                                                                                                                             |
| Navigation          | Start normal navigation now. Reuse eligible data and imports; never wait for idle or hover.                                                                                                                                                                                             |

`hover()` means actual pointer hover, with no dwell by default.
`hover({ delay: 100 })` cancels if the pointer leaves within 100 ms.
Idle and hover are independent: neither arms the other. A never-hovered
Link in this example makes **zero speculative loader calls**, even after idle.

**A list of 100 products isn't 100 different sets of JS.** For Links on
one router with the same idle settings, share one idle wakeup. Drop
obsolete Links, resolve their current destinations and share each route
object's readiness promise in a `Map`. If only `$id`
differs, warm root, layout and detail once each, not 100 times each. Scope
the map to this batch so failures and hot updates can retry. Module caching
alone saves downloads but not the repeated callbacks and promises.

Never merge data by route object: parameters and loader dependencies matter.
Intent and navigation start immediately. Defer general queue, priority and
bypass APIs. Distinct modules can still arrive in a burst. A centralized
data client such as TanStack Query can limit data requests, but it doesn't
see route imports. Don't add a public scheduling hook yet. Measure the
remaining cost of distinct imports after batching before revisiting it.

### Warm a destination without rendering a Link

```ts
import { preloadRouteCode } from '@tanstack/react-router'

const ready = await preloadRouteCode(router, {
  to: '/products/$id',
  params: { id: '42' },
})
```

This proposed **experimental function** takes the router and a typed
destination, not a route definition. Infer `to`, `params` and `search`
from that router. Resolve the same internal destination as Link, including
relative navigation and masks, then warm the whole matched branch. Do not
navigate, run guards or populate the data cache. A named export lets apps
omit the imperative wrapper, but React Link still retains the shared warming
implementation. No new router instance method.
Link and this helper share the internal per-route operation, so a batch
can match many destinations before starting imports.

**Result: `Promise<boolean>`.** Return `true` only when all matched code is
confirmed ready. Return `false` if any readiness is unconfirmed, including
when a component wrapper handles its own import failure. Propagated errors
reject the promise. Both `false` and rejection allow a later attempt.

### One typed plan, at the router or on a Link

```tsx
import { createRouter, type PreloadPlan } from '@tanstack/react-router'

const productPreload = { code: idle(), data: hover() } satisfies PreloadPlan
const router = createRouter({ routeTree, defaultPreload: productPreload })

// Inherit idle code warming; override only the data trigger.
const deals = (
  <Link to="/deals" preload={{ code: 'default', data: hover({ delay: 100 }) }}>
    Deals
  </Link>
)
// Keep the code schedule but never speculate on account data.
const account = (
  <Link to="/account" preload={{ code: 'default' }}>
    Account
  </Link>
)
// Skip idle. Hover still loads both code and data.
const cart = (
  <Link to="/cart" preload={{ data: 'default' }}>
    Cart
  </Link>
)
const logout = (
  <Link to="/logout" preload={false}>
    Sign out
  </Link>
)
```

The experimental `PreloadPlan` has **only** optional `code` and `data` fields, each
`Trigger | false`. Both `Link` and `createLink` accept this plan in React.
Their `LinkPreloadPlan` additionally allows `'default'`
per key as a reference to `createRouter` settings. A router default cannot
refer to itself. No other target or extension dependency in v1.
Inline literals are contextually checked. For a reusable value, `satisfies`
checks the literal **where it's defined** without widening its fields.
An unannotated variable still gets structural checks at the call site but
an extra key next to a valid one can slip through. Don't use `as PreloadPlan`.

### Experimental: identify the factory that started the loader

`preloadTrigger` is an optional, opaque `PreloadTrigger`. Compare it with
the **factory function itself**, not a descriptor, setup callback, string
or function name. No registration or event payload is needed.

```tsx
import { Link, type PreloadTrigger } from '@tanstack/react-router'
import {
  any,
  createTrigger,
  focus,
  hover,
  idle,
} from '@tanstack/react-router/triggers'

export const highlighted = createTrigger(({ element, fire, signal }) => {
  element.addEventListener('result-highlighted', fire, { signal })
})

export function freshness(trigger?: PreloadTrigger) {
  if (trigger === idle) {
    return 60_000
  }
  if (trigger === hover || trigger === focus || trigger === highlighted) {
    return 5_000
  }
  return 0
}

const link = (
  <Link
    to="/products/$id"
    params={{ id: '42' }}
    preload={any(idle(), hover(), focus(), highlighted())}
  >
    View product
  </Link>
)
```

Hoist custom factories and import the same reference in both places. Two
calls to `createTrigger` are distinct even with the same setup callback.
`any()` and `whileVisible()` forward the firing leaf; `intent()` reports
`intent` even when focus activated it. `hover()` and `hover({ delay: 100 })`
keep distinct subscriptions but both report `hover`. `fire()` takes no
arguments. Use a default policy for unknown or missing identities.

V1 keeps `preload: boolean` and `cause` unchanged. `preloadTrigger` belongs
to the invocation, not the match or cache key. Navigation, legacy strategies
and imperative preloads have no factory. Code-only warming never runs a loader.

```tsx
const Route = createFileRoute('/products/$id')({
  preloadStaleTime: 0,
  loader: ({ context, params, preloadTrigger }) =>
    context.queryClient.fetchQuery({
      ...productQuery(params.id),
      staleTime: freshness(preloadTrigger),
    }),
})
```

Here [TanStack Query decides freshness](docs/router/guide/preloading.md#preloading-with-external-libraries).
`preloadStaleTime: 0` makes a settled speculative result immediately stale
for subsequent router preloads. It doesn't disable in-flight sharing.
If hover starts a loader and a fast click joins it, the original invocation
still sees `preload: true`, `cause: 'preload'` and `preloadTrigger === hover`.
The click doesn't rerun the loader or change its trigger. Likewise, a hover
joining an idle preload can't promote it. Use the same query key and return
the same data regardless of trigger.

After an idle preload settles, hovering starts a new decision: `shouldReload`
sees `hover`, not `idle`. The loader receives that same factory if it runs.
Navigation gets no factory in either callback. No trigger goes into the cache.

**V2 candidate, not a v1 change:** replace the boolean and separate trigger
with `preload: { readonly trigger?: PreloadTrigger } | undefined`.
Read `preload?.trigger` for the identity. Imperative preloads still get an
object; navigation gets `undefined`. Truthiness checks continue to work,
but `preload === true` and callers expecting a boolean must migrate.

**Future module compatibility:** [#8842](https://github.com/TanStack/router/pull/8842)
(`250fbbdfe51956cdcfb3ba558198810a397cb43a`) type-checks modules separately
with a generated `RouteModuleRegister`. There is no global union to share;
modules need the same runtime reference for comparisons to succeed.
That branch uses `@tanstack/router-core/extensions`, not the root,
for portable framework augmentations. Reconcile these when integrating the
branches, not in this implementation.

### `createLink` gets the same plan

```tsx
import * as React from 'react'
import { createLink } from '@tanstack/react-router'

type AnchorProps = React.ComponentPropsWithoutRef<'a'> & {
  tone?: 'muted' | 'bold'
}
const Anchor = React.forwardRef<HTMLAnchorElement, AnchorProps>(
  ({ tone, ...props }, ref) => <a {...props} ref={ref} data-tone={tone} />,
)
const StoreLink = createLink(Anchor)

const product = (
  <StoreLink
    tone="bold"
    to="/products/$id"
    params={{ id: '42' }}
    preload={productPreload}
  >
    View product
  </StoreLink>
)
```

`productPreload` is the same `{ code: idle(), data: hover() }` above. No
second scheduler: [React](packages/react-router/src/link.tsx#L819-L825),
[Solid](packages/solid-router/src/link.tsx#L648-L652) and
[Vue](packages/vue-router/src/link.tsx#L843-L853) already delegate to Link.
The host forwards the ref to the actual anchor and passes through `href`
and composed handlers. Preserve host props and inferred `to`, `params`
and `search`; consume `preload` before DOM spread. Run the same idle, hover,
prevented-event, retarget and cleanup cases through a custom Link, checking
for one subscription per trigger and no duplicate work.

### Experimental trigger factories and composition

```ts
import {
  any,
  createTrigger,
  focus,
  intent,
  visible,
  whileVisible,
} from '@tanstack/react-router/triggers'

const near = visible({ rootMargin: '300px', delay: 0 })
const interested = intent({ delay: 80 })

// Our command palette dispatches this event on the highlighted result.
const highlighted = createTrigger(({ element, fire, signal }) => {
  element.addEventListener('result-highlighted', fire, { signal })
})

const after = createTrigger(({ fire }, { ms }: { ms: number }) => {
  const timer = setTimeout(fire, ms)
  return () => clearTimeout(timer)
})

const likely = any(hover(), highlighted())
const accessible = any(hover({ delay: 100 }), focus())
const warm = any(visible(), idle())
const conservative = whileVisible(idle())
```

Define the factory **once** with `createTrigger(setup)`. Call it inline
like a built-in: `highlighted()` or `after({ ms: 500 })`. TypeScript infers
the single options argument from setup's second parameter. `near`, `likely`
and `warm` are named results of factory calls, not live subscriptions.
Use `preload={{ code: warm, data: likely }}`. `any` forwards each emission
from any child. It does **not** permanently pick a winner.
At mount, the setup callback gets an `Element`,
`fire(): void` and a per-binding `AbortSignal`; it may return cleanup for an
observer or timer. No router or framework internals required.

`accessible` waits 100 ms for hover but acts immediately on focus. It has
no touch-start schedule. Use `touchStart()` separately or `intent()` for
all three. `warm` fires on either visibility or idle, even offscreen.
`whileVisible` (provisional name) arms its child only while visible.
Leaving cancels a pending idle wait; re-entry arms a new one. It does not
cancel imports already started. The distinction is current state versus a
past event. Defer generic `all()` and a condition algebra.

Factories are pure. An immutable `Trigger` describes bindings to its host:
register a composed event handler or request setup on mount. `createTrigger`
uses the latter. `any` forwards both kinds, so composing with `intent()` does
not turn adapter events into late DOM listeners. Only mount setup touches
the DOM. A trigger may fire synchronously; handle disposal during setup and
ignore queued callbacks after abort.

### Browser requirements

| Shared factory                   | Requirement and meaning                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `idle()`                         | `requestIdleCallback` and `cancelIdleCallback`. No implicit timeout or timer fallback. `idle({ timeout: 2000 })` explicitly allows a non-idle wakeup after the deadline. |
| `visible()`                      | `IntersectionObserver`. Default `rootMargin: '0px'`, no delay.                                                                                                           |
| `hover()`                        | Pointer enter/leave from a hover-capable pointer. A touch-only device need never fire it.                                                                                |
| `focus()` / `touchStart()`       | Host focus/blur or touch-start events respectively.                                                                                                                      |
| `whileVisible(t)`                | `IntersectionObserver` plus the child trigger's requirements.                                                                                                            |
| `intent()`                       | Host hover, focus/blur and touch-start handlers. Touch does not wait for dwell.                                                                                          |
| `mount()`                        | Client mount only; no browser scheduling API.                                                                                                                            |
| `media(query)`                   | `matchMedia` and change events on `MediaQueryList`.                                                                                                                      |
| `any(...)`, `createTrigger(...)` | Child requirements or the APIs used by custom setup, plus `AbortSignal` for disposal.                                                                                    |

Supply the required APIs, a polyfill or another strategy. Don't quietly
substitute `setTimeout` for idle or hydrate immediately. Missing APIs can
prevent activation, so applications must choose a supported strategy before
using it for hydration. This doesn't change legacy Link
or Start factory defaults, including Start's existing idle timeout and fallback.

### What happens on a React rerender?

```tsx
<Link
  to="/deals"
  preload={{ code: idle(), data: any(hover({ delay: 80 }), highlighted()) }}
>
  Deals
</Link>
```

An object alone doesn't solve this. Two calls to `hover({ delay: 80 })`
produce different references, whether they return objects or closures.
[React's Link prop comparison](packages/react-router/src/link.tsx#L861-L890)
can't see a delay captured inside a closure. Instead, expose a stable
implementation identity and normalized options on each descriptor, e.g.
`{ bind: bindHover, delay: 80 }` internally. Link compares those two fields.
It can distinguish _same settings, fresh object_ from _delay changed to 120_.
The subscription, not the React render, is the unit of reuse:

- During render, factories only describe a binding. Give built-ins a stable
  kind and immutable, normalized options. Compare those fields, not the new
  plan or object identity. Flatten nested `any` and deduplicate equivalent
  leaves across targets before comparing. For example,
  `any(hover(), any(hover(), highlighted()))` binds one hover.
  No global interning, function-source comparison or effect during render.
- At commit, retain equivalent bindings for the same element and destination.
  At 60 ms into that hover, a parent rerender with the same options leaves
  **20 ms**, not 80. Changing only the delay replaces the data binding,
  leaving the idle request alone. Event handlers see the latest committed
  destination. Discarded renders cannot change live callbacks or start work.
- Custom triggers compare factory identity, then primitive arguments by
  value and plain option records shallowly. A fresh `after({ ms: 500 })`
  keeps its timer. A changed `ms` restarts it. No deep comparisons: keep
  nested objects and callbacks stable when unchanged. Prefer passing `id`
  as an option to capturing it. If a factory must capture it, memoize the
  factory with `[id]`; a new factory intentionally replaces the binding.
- Strict Mode may replay setup/cleanup. Abort each old binding, ignore late
  events and reattach cleanly; preserve render-once semantics and reuse
  in-flight work. Test real parent rerenders, interrupted renders and
  remounts with timers and observer counts, not only `React.memo` bailouts.

**Link data is repeatable.** Subscribe once per equivalent trigger on a
Link, union its targets and run at most one full preload per emission.
If both targets share an equivalent trigger, run only the full preload.
Keep delays independent across triggers. A handled click cancels built-in
delays and queued idle work without restarting one-shot work. Keep custom
subscriptions alive (they own their timers) and allow later hover or focus
after a blocked navigation. Dispose subscriptions on replacement, retarget,
disable or unmount; ignore obsolete observer callbacks. A second
hover may matter after invalidation. Let [core](packages/router-core/src/load-client.ts#L812-L885)
decide freshness and share eligible in-flight loaders, including with a real
navigation. Do not cancel a shared import or loader when one Link disappears.
A navigation never waits for a trigger. Failed speculation
must not navigate or poison a later retry.

**Retire the code target only on `true`** for the current destination.
Keep a shared data listener live. On `false` or rejection leave code eligible
for a later emission, without an automatic retry loop. Report propagated
errors through Link's speculative error path. A retarget or hot update
invalidates the old completion.

### How a Link resolves a plan

1. With no configuration, do nothing. An omitted Link option inherits
   `defaultPreload`. Top-level `false` disables everything for that Link.
2. A single trigger `t` means `{ data: t }` on either router or Link:
   today's full preload with no separate code schedule. A scalar Link
   replaces the whole plan. Resolve legacy strings the same way.
3. **A Link object replaces the plan.** Omitted keys have no schedule.
   Under `defaultPreload: 'intent'`, `{ code: visible() }` warms code only;
   `{ code: visible(), data: 'default' }` also preloads on intent. A missing
   router default contributes nothing. `createLink` follows the same rule.
4. No merge flag or callback. `'default'` is a Link-only reference, not a
   strategy name. Omitting `code` doesn't stop `data` from bringing code.
   Omitting `data` means code warming cannot execute loaders.

## What should change in Hydrate?

Keep `when` and `prefetch`. Today's [TanStack Start strategies](https://tanstack.com/start/latest/docs/framework/react/guide/deferred-hydration)
**already return objects**. Consider [core `idle()`](packages/start-client-core/src/hydration/idle.ts#L9-L34):
it returns an `_s` setup closure that captures `timeout` (default 2000 ms)
and decides what to call with `prefetch ?? gate!.resolve`. [React's wrapper](packages/react-start-client/src/hydration/idle.ts#L15-L22)
adds `GenericHydrate` because [React `when`](packages/react-start-client/src/Hydrate.tsx#L23-L37)
requires a renderer (`_h`). The [core hooks](packages/start-client-core/src/hydration/types.ts#L56-L66)
for deciding whether to defer (`_d`), marker attributes (`_a`) and other
behavior (`_o`) are optional. A timer doesn't have to implement all of them.

The friction is reuse: a timer author should only schedule `fire` and
return cleanup. Link can bind `fire` to warming code, while Start can bind
it to prefetching or opening its gate. Neither a hydration gate nor a React
renderer belongs in the shared timer. Explicit timeout options also let
each host keep an equivalent pending timer across renders.

```tsx
import { Hydrate } from '@tanstack/react-start'
import {
  condition,
  interaction,
  onTrigger,
  visible as hydrateVisible,
} from '@tanstack/react-start/hydration'

// Today: choose one strategy per phase.
const reviews = (
  <Hydrate
    when={interaction()}
    prefetch={hydrateVisible({ rootMargin: '300px' })}
  >
    <Reviews />
  </Hydrate>
)
```

```tsx
// Experimental: reuse the exact same `warm` value as Link.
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

**Opt into the renderer.** Use `when={onTrigger(near)}` and
`prefetch={warm}`. The adapter keeps the generic hydration gate and replay
out of lightweight existing strategies. The direct `when={near}` prototype
retained the replay runtime even for a page using only the existing
`visible()`: the deferred-hydration fixture grew by 12,351 raw bytes across
all chunks, versus 2,604 initially, including the Link changes.
Use one imported `any()` combinator. It carries its children and composition
logic; keep it out of single-trigger bundles. Arrays would save an import
at the cost of baking list handling into every host. Preserve the allowed
hosts and phases of every child in the type: a composition containing a
Start-only condition or replay strategy cannot be passed to Link. Exclude
callbacks, `never()` and `load()` from composition. TanStack Start uses one
renderer and gate per boundary, not one per child.

- **Events vs state.** An event is an instant; a condition has a current
  value. [React rerenders](packages/react-start-client/src/tests/Hydrate.test.tsx#L627)
  and [Solid tracked reads](packages/solid-start-client/src/GenericHydrate.tsx#L307)
  must keep evaluating `condition(open)` or `condition(() => open())` until
  true, including on the first render. Use `condition(open && allowed)` for
  concurrent truth. `when={() => ...}` selects a strategy; it does not
  subscribe to arbitrary state. Avoid generic `all(hover, visible)`: “both
  happened once” and “still visible when hovered” are different. For the
  latter check current state at emission; don't save an old hover for later.
- **Prefetch vs hydration.** Stop each phase after its first request. A
  hydration request cancels outstanding speculative waits and starts or joins
  the code import immediately. Never wait for a future idle/visibility event.
  Keep [procedural prefetch](packages/react-start-client/src/GenericHydrate.tsx#L185-L292)
  for data and sequencing, extending `waitFor` to accept shared triggers
  without introducing a task plan. It can return `'prefetch'`, `'hydrate'` or
  `'abort'`; hydration can wait for the callback's returned promise. Preserve
  cooperative abort and the [split restrictions](packages/react-start-client/src/Hydrate.tsx#L35-L85):
  `split={false}` allows the callback, not code-prefetch strategies. Keep
  `never()` and `condition()` out of prefetch initially.
- **Boundary semantics.** Keep `load()`, `never()`, SSR markers, parent
  coordination, [compiler splitting](packages/start-plugin-core/src/hydrate-when-transform.ts#L335)
  and [interaction capture/replay](packages/start-client-core/src/hydration/interaction.ts#L251-L326)
  in Start. Only supported bubbling interactions can be queued for replay;
  a generic event subscription cannot promise it. Include every interaction
  child's marker in SSR output so events before client setup are not lost.
  Clean up losing listeners without dropping already queued events.
  A resolved gate never closes.
  Ordinary client navigation has no initial server HTML to defer.

**Worth changing while experimental:** replace the custom renderer-heavy
contract with `createTrigger` for ordinary subscriptions. Keep existing Start
factories as conveniences, including their semantics. Preserve callback syntax.
Shared `visible()` means literal visibility: `0px` margin and no dwell.
Preserve [Start visibility's 600px
default](packages/start-client-core/src/hydration/visible.ts#L30-L51) and
legacy Link's 100px at their existing entry points.

## What the router can do today

On [origin/main at `50f9be6`](https://github.com/TanStack/router/tree/50f9be67b882cf4922cec9e9f0bef099dd237920)
(`router-core` 1.172.0), [Link](packages/router-core/src/link.ts#L672-L684)
chooses one of `false`, `'intent'`, `'viewport'`, or `'render'`. The
[React](packages/react-router/src/link.tsx#L347-L481),
[Solid](packages/solid-router/src/link.tsx#L278-L393) and
[Vue](packages/vue-router/src/link.tsx#L227-L385) adapters all call
`router.preloadRoute`. There is no Link switch for imports without execution
of route loaders.

[That call](packages/router-core/src/load-client.ts#L2115-L2201) builds a
location, matches, runs the client load pipeline and follows internal redirects.
[In `createLoaderTask`](packages/router-core/src/load-client.ts#L775-L954),
`loadResource` starts eligible loader work, and `loadRouteChunk` starts
without awaiting that result. The router can cache data before a component
is ready. A [fresh data hit still needs its UI chunk](packages/router-core/tests/ready-route-loading.test.ts#L6-L73).
Navigation [reruns `beforeLoad` even when sharing loader work](packages/router-core/tests/public-preload-lane-contract.test.ts#L115-L160).
The [failed chunk regression](packages/router-core/tests/issue-6107-preload-chunk-failure.test.ts#L18-L47)
also exercises the UI import through `preloadRoute` itself.
Route `preload: false` gates speculative loader work, **not** the separate
chunk call. It is not an instruction to skip all matching or `beforeLoad`.

### How to warm all matched route code

**On the baseline**, `loadRouteChunk` resolves `route.lazyFn` (the
[lazy UI options](packages/router-core/src/fileRoute.ts#L140-L160)) and
[component preload hooks](packages/router-core/src/load-client.ts#L43-L108).
That is different from the [baseline `lazyFn`](https://github.com/TanStack/router/blob/50f9be67b882cf4922cec9e9f0bef099dd237920/packages/router-core/src/router.ts#L2850-L2860)
used for loaders: it imports **and calls** the export.

**Local implementation.** The experimental `lazyFn(...).preload()` returns
`Promise<void>`. The [typed branch helper](packages/router-core/src/preloadRouteCode.ts)
combines that hook with the UI chunk loader and returns `Promise<boolean>`.
The [matched-route tests](packages/router-core/tests/load-route-chunk.test.ts)
exercise the public destination API. Per-route warming stays internal.

1. [Match the destination branch](packages/router-core/src/router.ts#L1808-L1823)
   without starting a load. For each match, start `loadRouteChunk(route)`
   and the split loader import in parallel.
   No need to wait for lazy UI options to discover a loader. It uses the
   [same function or `handler` selection](packages/router-core/src/load-client.ts#L841-L844)
   as the data path. Eager functions have nothing to warm. No data-cache
   writes. Importing still evaluates module top-level code.
2. [The function returned by `lazyFn`](packages/router-core/src/router.ts#L2851-L2881)
   now exposes a typed `.preload()` hook. Both paths use the same importer;
   only invocation calls the export with the real loader context. The
   [plugin](packages/router-plugin/src/core/code-splitter/compilers.ts#L709-L734),
   [generator](packages/router-generator/src/generator.ts#L725-L736) and
   [manual `lazyFn` calls](docs/router/guide/code-splitting.md#L351-L381)
   already supply it. No second manifest, URL guessing or dummy loader call.
3. Only explicit warming retains an import promise on its wrapper. Execution
   joins it, never a cached loader **result**. Without warm-up, the importer
   still runs on every invocation; the module system deduplicates identical
   URLs. Clear failed imports and drop fulfilled ones in development for
   [HMR](packages/router-plugin/src/core/hmr/handle-route-update.ts#L68-L81).
   Report speculative import failures without navigating. Allow a later
   trigger or navigation to retry; don't promise recovery from a cached
   module evaluation error. A failed chunk doesn't invalidate successful siblings.

**A fulfilled component preload isn't proof of success.** [React](packages/react-router/src/lazyRouteComponent.tsx#L31-L58)
and [Solid](packages/solid-router/src/lazyRouteComponent.tsx#L20-L39)
catch import errors for the render path. [Vue](packages/vue-router/src/lazyRouteComponent.tsx#L45-L69)
swallows missing-module failures but rethrows other errors. The built-in
wrappers remove their client `.preload` on success and retain it on failure;
arbitrary user hooks need not do so. The loader prerequisite preserves those
semantics. Before retiring a Link binding, have adapters signal confirmed
success for built-in components without changing render-time recovery.
If success is unknown, keep the binding retryable. Test a failed component
import followed by a successful retry, not just rejected loader imports.

**Grouping changes bytes, not execution.** [By default](packages/router-plugin/src/core/constants.ts#L4-L18)
the loader is eager. With [separate chunks](packages/router-plugin/tests/code-splitter/snapshots/react/2-components-combined-loader-separate/arrow-function.tsx#L1-L12),
idle starts both imports. With [one group](packages/router-plugin/tests/code-splitter/snapshots/react/3-all-combined-errorComponent-separate/arrow-function.tsx#L1-L12),
two importer functions reference the same module URL. Let the module loader
share the fetch and evaluation; each wrapper still needs its own export.
Data first can bring UI bytes along in that group. Code first never calls
the loader, even when grouped. The tradeoff is downloading loader JS for
links the user may never hover.

**Where the guarantee ends.** Include pending UI because the normal load
requests it. Import a standalone error or not-found chunk only when its
[boundary is selected](packages/router-core/src/load-client.ts#L1231-L1248);
grouped ones may already be present. Static dependencies come with imports.
A redirect behind a guard, an `import()` inside user code, or a deferred
widget can't be predicted by route matching. Do not run application logic
to discover them.

## Later only: experimental React view cache

Do not ship a `prerender` key, type placeholder or runtime import with the
initial plan. If the experimental feature lands, its React subpath can
augment the same `PreloadPlan` for `createRouter`, `Link` and `createLink`
with `prerender?: Trigger | false`. Existing plans remain valid and do not
opt into hidden views just by sharing a trigger. No other adapter needs it.

```tsx
import { pointerDown } from '@tanstack/react-router/triggers'
import {
  createViewCacheOutlet,
  viewCachePrerender,
} from '@tanstack/react-router/view-cache'

const press = pointerDown()
const router = createRouter({
  routeTree,
  defaultPreload: { code: near, data: interested, prerender: press },
  outlet: createViewCacheOutlet({
    prerender: viewCachePrerender({ mode: 'opt-in' }),
  }),
})

const catalog = (
  <Link to="/catalog" preload={{ code: 'default', data: 'default' }}>
    Catalog
  </Link>
)
const orders = (
  <StoreLink to="/orders" preload={{ code: 'default' }}>
    Orders
  </StoreLink>
)
```

Here `false` removes a schedule, not another target's prerequisite. A press
requests a full preload even if data hasn't fired or is independently off.
Join eligible data in flight, start missing code and deliver the full preload
event. Only an omitted `preload` or explicit `prerender: 'default'` inherits
the view schedule. In these examples Catalog keeps both earlier schedules
and Orders only the code schedule. Neither requests hidden rendering. A
scalar full preload can defer to outlet policy without inheriting a trigger.
Top-level `false` always disables all speculation.
This is hidden React rendering, not browser speculation or static HTML.

[#9145 at `3f58298`](https://github.com/TanStack/router/pull/9145) adds
[`'pointerdown'` and split scheduling](https://github.com/TanStack/router/blob/3f582980c9e3baf4c6b067d1715e818a3f8210b7/packages/react-router/src/link.tsx#L352-L394).
Its React `@tanstack/react-router/view-cache` subpath
[augments types](https://github.com/TanStack/router/blob/3f582980c9e3baf4c6b067d1715e818a3f8210b7/packages/react-router/src/viewCache.tsx#L41-L54)
with `{ data?, prerender? }`. The PR's `data` still means today's **full**
preload. It has no code-only mode. A prerender trigger also loads the route,
even if the data trigger never fired.

Keep the PR's [outlet decision](https://github.com/TanStack/router/blob/3f582980c9e3baf4c6b067d1715e818a3f8210b7/packages/react-router/src/viewCache.tsx#L697-L757)
after the [full preload event](https://github.com/TanStack/router/blob/3f582980c9e3baf4c6b067d1715e818a3f8210b7/packages/router-core/src/load-client.ts#L2247-L2255).
React 19.3+ with `viewCachePrerender()` can prepare missing views in hidden
`<Activity>` trees only while idle and with successful matches. A route that
would mount can veto caching or prerendering. Then an explicit Link/call choice
wins, then a route opt-in, then the outlet mode (default `opt-out`). The
outlet owns eviction and reuse. A veto can prevent rendering **after** loading;
it is not a network budget.

**Integration decision:** coordinate names before shipping either object API.
With these semantics the PR's `{ data: 'intent', prerender: 'pointerdown' }`
becomes `{ data: intent(), prerender: press }`. An additional `code` schedule
is useful only to get an earlier start.

## Compatibility and packaging

**One v1 Link, two input forms.** The React implementation leaves string
strategies on the existing event and effect path, including mouse events,
render-once behavior and the viewport margin. Only trigger inputs need
descriptor comparison and subscriptions. Both paths use the same full
route preload and navigation. In v2 remove the string path and its
legacy strategy names together; keep the `'default'` reference. A
migrated call site works in both releases:

```tsx
// Today: defaultPreload: 'intent', defaultPreloadDelay: 75
// <Link to="/orders" preload="viewport" preloadDelay={120} />

// Experimental migration path for the additive release and v2
import { intent, visible } from '@tanstack/react-router/triggers'

const ordersVisible = visible({ rootMargin: '100px', delay: 120 })
const router = createRouter({
  routeTree,
  defaultPreload: intent({ delay: 75 }),
})
const orders = (
  <Link to="/orders" preload={ordersVisible}>
    Orders
  </Link>
)
```

For parity, map `'render'` to `mount()`, `'viewport'` to
`visible({ rootMargin: '100px', delay })` and `'intent'` to `intent({ delay })`.
Only legacy strings read `preloadDelay`, then
[`defaultPreloadDelay` (50 ms)](packages/router-core/src/router.ts#L222-L242).
Explicit factories own their delays, including defaults. Shared `visible()`
and `hover()` have no delay. Touch intent stays immediate; hover/focus and viewport
leave cancel pending work. Render and pointer down never wait. Preserve
render-once per mounted Link in React/Solid and per changed destination in Vue.
Keep [composed handler ordering](packages/react-router/src/link.tsx#L649-L661),
`preventDefault()` and [focus from a ref](packages/react-router/tests/link.test.tsx#L184-L227)
in the adapter. A passive effect adding native listeners cannot preserve them.
Custom native events follow native ordering. Keep the current destination,
disabled/external/`reloadDocument` exclusions, SSR output and modified clicks.
Keep `Route.Link`, `getRouteApi().Link`, `createLink`, `useLinkProps` and
`linkOptions` consistent, including route type inference.

**Server rendering.** `Link` and `createLink` return static props before
resolving plans, comparing triggers or binding events. Browser-only factories
remain distinct policy keys but return one inert leaf in server builds
without reading options. `any()` keeps
its children because nested TanStack Start conditions and replay events
affect server HTML. No compiler transform, interning or request-level cache.
Inline plans still construct caller-side objects. Hoist static plans outside
the component or use `defaultPreload` to avoid that cost across a list.
[React Compiler](https://react.dev/learn/react-compiler/introduction) can
reuse computations on updates; it doesn't guarantee sharing across separate
instances or first renders. Require no regression on existing Link SSR.
Measure the whole caller, not just Link, for inline vs hoisted plans.

**What can shake out?** Import named factories from the adapter's
`/triggers` entry (`@tanstack/react-router/triggers` for now).
Share the side-effect-free implementation in core.
No global registry, eager DOM setup, Start import from Router or
switch over all strategies. Keep `hover`, `idle`, `media`, `any` and future
triggers outside the legacy graph. A Link accepting runtime strings still references their
implementations, even if an app passes `false` everywhere. Only v2 removes
that floor across the default graph. Shared scheduling and navigation still
cost bytes; importing one factory should not retain its siblings.

### Evidence from the React prototype

The [matched production builds](benchmarks/bundle-size/README.md) use one
entry and three lazy chunks in both arms. With `preload={false}`, source
attribution retains plan resolution, binding, comparison and matched-route
warming, but no idle or event scheduler. Opting into
`{ code: idle(), data: any(hover(), focus()) }` adds the idle queue, event
handlers and group code, not the media, visibility or custom trigger
implementations. The largest shared function is binding reconciliation.
Reusing equivalent bindings keeps existing subscriptions and their timers.

Production bytes, **initial / all chunks** (raw, Brotli, gzip), before
the independent hydration fixes. Existing scenarios compare `50f9be67b8`
with the prototype; the last row compares the same new fixture with and
without its preload plan on the prototype. Don't add the two graphs.

| Scenario                         | Initial           | All                 |
| -------------------------------- | ----------------- | ------------------- |
| React Router minimal             | +2603, +853, +900 | +2603, +855, +901   |
| React Router full                | +2605, +823, +932 | +2605, +823, +932   |
| React Start deferred hydration   | +2621, +760, +940 | +3683, +1139, +1354 |
| Opting into the plan vs disabled | +1899, +584, +687 | +1899, +580, +685   |

Grouped revert attribution on React Router minimal puts 2,567 raw bytes
in the integrated Link path and 36 in loader context propagation. The latter
also affects Solid and Vue. Reusing bindings and simplifying handler
selection removed 108 raw bytes from minimal. The remaining non-opt-in cost
is the chief tradeoff of accepting plans directly on today's Link.

The [existing SSR comparison](https://app.codspeed.io/TanStack/router/runs/compare/6b22aaf3932a397b64a7a62b..6b22ab31e5f70c74febb7f23)
was unchanged in local CodSpeed walltime. In the [200-link production fixture](https://app.codspeed.io/TanStack/router/runs/6b22ab6f932a397b64a7a64e),
minimum times for disabled / intent / inline / hoisted were
151.5 / 157.6 / 156.6 / 157.2 microseconds for Link and
223.5 / 223.7 / 224.5 / 223.3 for `createLink`, with identical HTML.
The server build retained the inert descriptor, not idle or intersection
setup. These are noisy local minima, not proof of identical CPU cost;
macOS profiling was unavailable. Hoist static policies to avoid repeated
construction, not because this run demonstrates a speedup.

Both [Link](e2e/react-router/preload-triggers) and
[Hydrate](e2e/react-start/preload-triggers) run in production with React
Compiler off and on. The on builds require compiler success events for
`ProductLinks`, `Home` and `Counter`. The same builds cover a router plan,
an omitted Link setting, replacement, selective inheritance and `false`
using different split destinations. Behavior doesn't depend on a specific
memoization transform. No browser click-to-paint conclusion: the earlier
split-loader-only run was interrupted and doesn't measure this integration.

### Alternative: `import { Link } from '@tanstack/react-router/future'`

Two thin entries could share destination, active state, refs, SSR and click
handling, but only the old one could import the string resolver. A wrapper
around today's Link, a renamed export or a runtime flag keeps both.

Even then, the route classes themselves close over the old Link:
[React](packages/react-router/src/route.tsx#L277-L281),
[Solid](packages/solid-router/src/route.tsx#L271-L274) and
[Vue](packages/vue-router/src/route.ts#L273-L279). Root routes and `RouteApi`
do too. A real opt-in graph without legacy strategies would also need these
factories (including generated file routes) to bind the new Link, e.g. via
an app-wide entry selection. That is a larger migration than one import.
Mixed apps that still use the legacy binding pay for it.

If previewed, leave `defaultPreload: 'intent'` working on old Links but
ignore inherited strings in `/future` with a development diagnostic. Supply
an explicit descriptor there or migrate defaults to descriptors both entries
accept. Then the v2 upgrade is import-only. This stricter preview does not
justify a second API just for tree shaking.

## What other frameworks let you configure

Official guides as reviewed on 2026-12-16; version-specific details are
identified separately.

| API                                                                                                                                        | Choices and limits                                                                                                                                                                                                                                                                                                                             | Lesson                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [SvelteKit link options](https://svelte.dev/docs/kit/link-options)                                                                         | Ancestor or link `data-sveltekit-preload-code="eager\|viewport\|hover\|tap"`; `data-sveltekit-preload-data="hover\|tap"` loads **both**. The template uses hover on `body`. Both respect data saver.                                                                                                                                           | Separate schedules are useful even when one subsumes another. State dependencies explicitly.     |
| [React Router Link](https://reactrouter.com/api/components/Link)                                                                           | Framework mode `prefetch="none\|intent\|render\|viewport"` defaults to `none`, covers data and modules together. Route discovery is separately `discover="render\|none"`.                                                                                                                                                                      | Preserve an easy full-preload shorthand. Discovery is a different operation.                     |
| [Angular `@defer`](https://angular.dev/guide/templates/defer) and [incremental hydration](https://angular.dev/guide/incremental-hydration) | `@defer (on interaction; prefetch on idle)` separates rendering from code fetch. Multiple triggers are OR; `when` latches. `hydrate on`, `hydrate when` and `hydrate never` govern initial SSR hydration separately.                                                                                                                           | Reuse vocabulary, not lifetimes. No implicit repeated rendering when a condition flips back.     |
| [Vue 3.5+ async components](https://vuejs.org/guide/components/async.html#lazy-hydration)                                                  | `hydrate: hydrateOnVisible({ rootMargin: '100px' })`, idle, media and interaction are named imports. Custom `(hydrate, forEachElement)` can return cleanup. [3.5.13 source](https://github.com/vuejs/core/blob/v3.5.13/packages/runtime-core/src/apiAsyncComponent.ts#L123-L137) loads an unresolved component before installing the strategy. | Adopt small imported functions and teardown. Delaying hydration alone does not mean delaying JS. |

## Deferred edge cases

- [#8668](https://github.com/TanStack/router/issues/8668): In a follow-up,
  `never()` should render its children normally after client navigation.
  This work does not change its behavior.
- Measure the remaining burst of **distinct** route imports before adding
  scheduling. A shared idle callback doesn't spread the work across frames.
- A custom component preload hook may remain installed on success. Treat
  readiness as unknown rather than defining another completion protocol.
- Revisit rearming already retired code-only bindings after a development
  hot update, and recovery from browser-cached module evaluation failures.
- Don't generalize replay to arbitrary custom events, or infer that every
  native event and React's synthetic event have identical ordering.

## Acceptance criteria

**Release requirement:** Mark every new export, type, option and member
as experimental in the guides and with `@experimental` in its public JSDoc.
This includes `/triggers`, `PreloadTrigger`, `preloadTrigger`, `preloadRouteCode`, `lazyFn(...).preload()` and
new forms of `preload`, `defaultPreload`, `when`, `prefetch` and `waitFor`.
For existing props, label the new type or overload and describe the distinction
on the prop itself. Don't tag an entire stable API. Check the published
declarations and editor tooltips through each adapter, including `createLink`.
Apply the same rule to any later prerender integration.

Before shipping, compare existing and migrated Links across all three adapters.
Exercise hover cancellation, ref focus, retargeting, a click during preload,
redirects and route opt-outs. For separate and grouped chunks, verify idle
loads the loader module but makes zero loader calls, hover reuses it, and
hover first starts the full preload, including UI even on a fresh data hit.
Check overlap, retries, per-key opt-outs, nested `any` and fresh inline props
across rerenders. With 100 distinct product IDs on the same three-route
branch, count one idle callback, up to 100 destination lookups, three route
warm-ups and one call per cold importer. Count module fetches separately
because grouped importers can share a URL. Assert zero loader calls on idle
and distinct data for two different IDs on hover.

Test hydration winning before prefetch,
replay, condition changes, teardown and SSR. Inspect production bundles for
legacy, single-trigger, mixed and v2-style apps **with real route trees**:
check retained modules and raw/Brotli/gzip for initial and all chunks, then
compare Link-heavy navigation and click-to-paint. These are acceptance
criteria, not measured results.
