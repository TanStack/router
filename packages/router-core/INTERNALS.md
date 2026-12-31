# Match loading internals

This document describes the architecture that loads route matches on the
client, on the server, and across hydration. It is for maintainers of router
core and the framework adapters.

Match loading coordinates several asynchronous flows, but its runtime
coordination state is limited to actual writers and owned resources. Phase names
and invalid transitions belong in TypeScript whenever possible; they do not
justify a second runtime state machine.

All `_`-prefixed fields mentioned here are internal. Their spelling and shape
may change, but the ownership rules in this document must continue to hold.

## Vocabulary and the short version

- A **match** is one route at one concrete set of path params, search-derived
  loader dependencies, and loader/cache identity.
- A **lane** is one location plus its ordered array of matches.
- A **generation** is one concrete match result for a match ID. Several
  generations can share an ID while holding different loader data or ownership;
  a newer one can exist without being the one currently displayed.
- A **loader flight** is one loader invocation together with its promise and
  abort controller. `router._flights` lets later consumers find the newest
  same-ID flight.
- A **lease** is one claim on a flight: by a match that uses it, or by a load
  that may still join it. Registry membership makes a flight discoverable;
  leases keep it alive.
- **Semantic state** is the accepted lane used for reuse and lifecycle
  decisions. **Presentation state** is the lane currently exposed to rendering
  and selectors.
- A **cutoff** is the end of the match prefix allowed to render or contribute a
  particular output. The first pending or terminal boundary normally sets it,
  even though later matches remain structurally present.
- To **publish** is to replace router state that renderers or users can observe.
  An **identity check** means that publication is allowed only while the exact
  owner or base reference used to produce the result is still current.

The normal client flow is:

```text
match a private lane
  -> build context and run beforeLoad parent-first
  -> run eligible loaders and component readiness work
  -> select one final outcome and derive assets
  -> publish only if the navigation still owns the result
```

An ordinary foreground or preload loader success can gain an independent cache
owner while its lane is still private. This is per-match data reuse, not lane
publication; unresolved loader work remains owned only by its consumers.

Preloads run the same work without publishing a lane. Server loading uses a
request signal instead of a client navigation owner. Hydration reconstructs the
accepted server prefix, then hands any remaining client work to the initial
client load.

## The architectural rule

For each mutable result, there must be one answer to each of these questions:

1. Who may publish it?
2. Who owns the work and cancellation signal that produce it?
3. What proves that the answer is still current after an `await`?

Do not add a flag, counter, copied deadline, or second completion promise merely
to describe an existing fact. Add runtime state only when it removes an
independent writer, resource owner, or invalid transition.

The main authorities are:

| Authority                    | What it owns                                                        |
| ---------------------------- | ------------------------------------------------------------------- |
| `_tx`                        | The client navigation allowed to commit and publish foreground flow |
| `_preflight`                 | The current client plan or asynchronous hydration reconstruction    |
| `_handoff`                   | The one-time offer of a hydrated lane to the first client load      |
| `_committed`                 | The accepted current lane, base of planning and background work     |
| `_entered`                   | The matches that the last navigation rendered, for lifecycle hooks  |
| `stores.published`           | The exact match array offered to the renderer                       |
| `stores.matches`             | The same presentation with live fetching progress for users         |
| `router._cache`              | Off-screen loader generations preferred during same-ID planning     |
| Active preload entry         | Cancellation, cache clearing, and private redirect-chain ownership  |
| Loader flight registry entry | The latest same-ID loader generation available to new consumers     |
| Flight lease                 | Ownership keeping that loader work alive                            |
| Pending session              | One reveal/minimum-visible deadline and its current owner           |
| React acknowledgement slot   | The one requested publication whose render may settle a transition  |
| Request signal               | Lifetime of one server request and any accepted SSR stream          |
| Accepted SSR stream response | Cleanup ownership transferred from the handler to the response body |

These authorities are related, but none is a substitute for another. In
particular, presentation is not semantic authority, registry membership is not
resource ownership, and a promise settling is not permission to publish.

## Code map

- `src/router.ts` matches locations, creates match objects, owns public router
  state, history, cache operations, and entry points into loading.
- `src/stores.ts` holds the status, the locations and the two lists of visible
  matches.
- `src/link-state.ts` derives what a link shows, `src/blocker.ts` implements
  `useBlocker`, `src/outlet-page.ts` creates what a page of `useOutlet` reads,
  and `src/head.ts` builds the tags of the document, each for all frameworks.
- `src/load-client.ts` owns client planning, transactions, preloads, redirects,
  background reloads, commits, and hydration reconstruction.
- `src/loader-flights.ts` holds the loaders that several loads share,
  `src/pending-ui.ts` decides when pending components appear and how long they
  stay.
- `src/load-server.ts` runs the request-local server lane.
- Both loaders use `src/route-hooks.ts` (what hooks and loaders receive and
  return), `src/failure-placement.ts` (which match displays a failure) and
  `src/route-chunks.ts` (lazy route files and the code of components).
- `src/ssr/createRequestHandler.ts` connects request lifetime, server loading,
  dehydration, redirects, rendering, and cleanup.
- `src/ssr/handlerCallback.ts`, `src/ssr/ssr-server.ts`, and
  `src/ssr/transformStreamWithRouter.ts` transfer stream ownership and
  coordinate serialization, injection, abort, and cleanup.
  `src/ssr/hydrationScripts.ts` owns the request-local hydration script queue
  and framing; `src/ssr/htmlBoundaryScanner.ts` owns the byte matchers.
  See `src/ssr/STREAMING.md` for the transport contract.
- Framework `Transitioner` and `Matches` implementations acknowledge exact
  publications and render only through the selected boundary. Framework
  `RouterClient` and render-to-stream implementations complete hydration and
  connect request abort to their renderer.

## Semantic state and presentation state

The rewrite deliberately separates two views of matches.

### Semantic matches

`_committed` is the accepted current semantic lane and the base for planning and
background work. Pending presentation never replaces it. Users can hold its
objects, so a change such as a new `isFetching` phase replaces the match with a
copy. `_entered` keeps the matches that the last navigation rendered: lifecycle
hooks compare navigations, not background refreshes in between.

For an individual match ID, matching first consults `router._cache` and then
falls back to `_committed`. A cached loader generation can therefore shadow the
currently displayed same-ID generation for future planning without becoming
current presentation or lifecycle authority.

Semantic matches may own loader-flight leases. They are not mutated by losing
transactions or by pending presentation.

### Presented matches

`stores.published` holds the exact array offered to the framework. Route
renderers, field-only hooks, head tags, scripts and boundary reset keys follow
this snapshot. `stores.matches` is the live view for `router.state`, full-match
hooks and devtools. Both views have the same membership and order. The live view
is a copy: `router.state.matches.reverse()` in user code must not change what
the router works with.
Before `pendingMs` expires it can still contain the source presentation. Once
pending presentation is published, it contains the whole destination lane,
including descendants that are still loading. Terminal publication follows the
same membership rule: errors and not-found results are published on the
selected boundary, but neither removes
structurally matched descendants. The framework renderer derives its cutoff
from the first pending or terminal boundary instead of requiring core to hide
descendants.

The render cutoff also bounds route response headers, SSR manifest assets,
dehydration, and cache exclusion during commit. Framework construction of head
and scripts uses the closely related asset cutoff. It normally stops at the
same boundary, with one selective-SSR hydration exception. The document also has
assets below a `'data-only'` match, and below a client-only match that has no work
to do. While hydration shows the pending UI of such a match, its `_assetEnd` keeps
these assets active until the client continuation commits. A structural
descendant below the relevant
cutoff remains observable in state, but it cannot contribute that output or
evict a newer cache generation merely because it is present in the lane.

Start's static early hints are another deliberate exception. They are
speculative route-tree hints emitted before loading selects a terminal boundary,
and an already-sent 103 response cannot be retracted.

A publication replaces both lists. Hooks find their match by route ID, not by
match ID: `useMatch({ from })` keeps one subscription when params, search, or
loader dependencies produce a new match of the same route. The renderer is
notified last in the batch, because Vue and React render later: a synchronous
state or match observer can supersede an offer before they queue the render.
Solid renders while the stores are set, so its adapter reverses that order. A
departing match is then released together with the render of its successor.

A legacy `notFoundRoute` that is also part of the route tree can occur twice in
a branch. The first match renders the route and answers its hooks. On the server
`stores.byRoute` holds these matches, so nested outlets need no search.

This distinction matters for user code. Once the destination is presented, a
selector can inspect every destination match and observe `isFetching` while the
renderer still shows only the valid prefix. Before that publication, same-ID
matches in the source presentation can expose updated fetching state, but a new
destination-only match is still private.

Pending entries are snapshots without leases. They may copy loader data and
context for presentation, but they never become a planning base and never own
semantic resources.

### Location state

`stores.location` is the requested location. It can advance before loading
finishes. For foreground client navigation, `stores.resolvedLocation` advances
only after the framework transition acknowledgement settles. Settlement, not a
`true` render result, is what permits navigation completion. Router `status` is
`pending` during that interval and returns to `idle` at completion. A `true`
result separately permits `onRendered` and pending minimum timing. Server
publication and hydration perform their request/initial-load handoffs directly,
as described below.

Every load and every `router.update()` parses the current history entry again,
also for the same URL. Rewrites, search parsers and search middleware can change,
and they can read more than the URL, for example who has signed in. A load
publishes its location object, and the links on screen only look again when they
get another one. Only the handlers of a document request let `load` take over
what their `update` has just parsed (`_skipLocationUpdate`).

`_base` holds what `buildLocation` reads from a location it starts from: the full
path of its deepest route, its search, and its params. `matchLocation` returns it
next to the matches but stores nothing. Every load stores it for its location, so
relative links cost no second match once the location is loaded. The first build
that reads any other location matches it. The search and the params are those of
the matches, so an updater gets copies of them.

### Links

`_getLinkState` returns what a link shows: its `href`, whether it is active, and
the `href` of its destination within the app. A link that is blocked or leaves
the app has no active state. The result keeps its identity when nothing changed,
so a navigation that leaves a link as it was renders nothing.

The links of one route build from one shared location. A navigation that removes
this route does not change that location when it is published
(`_isRouteDeparting`): the links keep what their page still shows and do no
work. The route unmounts with the commit, and every other outcome publishes a
newer location. A click and a preload use the location that the shown `href` was
built from.

No framework corrects the attributes of the server while it hydrates. So links
start with the location that the document was rendered for
(`_getDocumentLocation`) and change to the current one when they are hydrated,
which can be after a navigation. A server knows neither a hash nor what a mask
hides.

### Pages of `useOutlet`

The hook is experimental.

An app can keep a page of `useOutlet` rendered after the router has left it, for
example to animate it out. Its matches are no longer in the lists then, or have
other params. So the page renders below a router of its own
(`createPageRouter`). That object inherits from the real router and only replaces
what a page reads: the stores, `latestLocation`, `matchRoute` and the load that
links ask about (`_tx`). Its `_isLeft` tells blockers that the router has left the
page. Navigations, loads, the cache and the history stay with the real router, so
`navigate()` and `buildLocation()` with a relative `to` start at its location. The
page of a layout inside of another page builds on the router of that page.

`getOutletKey` names a page: its route and path params, or the layout and the
kind of its failure view. While the router is at the page, the stores of the page
answer like the real ones. Afterwards they return what the page had when its
matches were published last: plain values that later loads do not change, in a
state that loads nothing.

- React keeps the state of a page behind its pending UI. If the router leaves the
  page then, the page goes back to the matches it had before (`settled`), so that
  its state stays. Solid and Vue have already dropped the state, so there the
  pending UI stays.
- The router lets go of a page that an app removes. So the stores of a page in
  React and Vue (`createPageStore`) are no computed atoms: an atom that is read
  without a subscriber stays with its sources.
- React's `<Activity>` ends the subscriptions of a hidden page. When it shows the
  page again, effects run before React notices that the values have changed. So
  when the state of the page changes while it is hidden, the page gets another
  router object in its context, which renders everything that reads the router in
  the same step. In all other cases the object stays the same, and effects that
  depend on it do not run again.

The server renders a page once, so it uses the real router.

### Head tags and scripts

`getHeadTags` builds the tags of the document head from the matches up to the
asset cutoff, `getSsrBodyScriptParts` the ones of `<Scripts />`.

React hydrates the document and renders these elements itself. Solid and Vue do
not hydrate the head: there `createTagUpdater` takes over the elements that the
server rendered for the page, adds new ones and removes those of a page that is
left. The server writes a hash of every tag into its element (`data-tsr-tag`),
and the browser finds the element by it. Neither its place nor its attributes
would do: other scripts insert elements into the head, a script of the page can
adapt a tag to the visitor before the page hydrates, and the browser hides nonces
on a page with a content security policy.

Only the first update of `HeadContent` removes what the server rendered and no
updater uses, because the browser renders it differently. When `HeadContent`
leaves, an error view replaces the whole document. The stylesheets of the server
stay for its `HeadContent`.

While a component replaces another one, both can ask for the same tag. They share
its element: `elements` has it by its tag, `_users` counts the updaters that need
it, and the last one removes it. Within one updater every tag has its own
element. An element that something else has removed from the document is replaced.

A stylesheet of the manifest that the server rendered stays until the document is
closed. The module loader of the bundler does not add a stylesheet that is in the
document already, so another page that uses the same file would lose its styles.

A script runs when it is added to the document, so the updater adds scripts when
the page is there. `injectScript` first looks for the same script, therefore the
updater removes the tags that are gone before it adds others. The type of an
existing script does not count: tools that ask visitors for their consent change
it so that the script does not run. `injectScript` must not create an element for
this comparison: a page that enforces Trusted Types throws when a script gets a
URL from a string.

### Errors during rendering

The loader reduces failures before anything renders. What a component throws is
decided by the framework: one error boundary around the content of a route
handles errors and `notFound()` alike. A boundary that has no component for the
kind of failure, or meets a `notFound()` with the ID of another route, throws it
again, so the boundary of the parent route decides. That boundary also gets an
error of the component that a boundary shows.

The root is the last stop: it shows what no other route displays, with its own
component, the default of the router or a built-in view. That includes a
`notFound()` that names a route without a view. The route that throws must not
show the `defaultNotFoundComponent` itself, because the application can place its
own `CatchNotFound` around an `<Outlet />`. With `disableGlobalCatchBoundary` the
root is a route like the others, so an error without a view leaves the router. In
Vue even a rejected event handler would replace a working page otherwise.

Nothing surrounds the root. An error of its shell, of a view that the root shows,
or of the `onCatch` of the application reaches the framework, and React and Solid
remove the application until the page is reloaded. The router causes some of these
errors: it renders the shell while the guard of the root still runs and after it
has failed, so the shell can lack the context that its types promise.

A boundary never writes to a `notFound()` that it displays. The application can
throw the same object again on another page, which can have its own view.

React and Vue render the boundary for a route that has a component for one of
the two, and only in the browser: their server renderers cannot replace a failed
component. Solid renders it for every route, except for one without such a
component when `disableGlobalCatchBoundary` is set: a Solid boundary removes its
content even when it throws the error again.

### Canonical locations and rewrites

Initial client and server canonicalization compares `publicHref`, the
browser-facing URL produced by the rewrite contract. Parsed semantic `href` and
rebuilt `href` are not necessarily symmetric: input and output rewrites run in
opposite directions. The client ignores a trailing-slash-only difference while
the server can redirect to the exact browser-facing canonical URL.

## A lane and its phases

A lane is one location plus an ordered array of work matches. One function
per environment, `executeClientLane` or `executeServerLane`, takes it through
its phases in order:

```text
matched -> contextualized -> reduced -> projected
```

The phases are consecutive statements of that function, not runtime states or
type tags. A later phase cannot run before an earlier one because the code
that implements it comes later.

### Matched

Matching establishes route order, params, validated search results, loader
dependencies, match IDs, initial status, and possible semantic reuse. It does
not run `beforeLoad` or grant publication authority.

A match ID identifies loader/cache compatibility. It is derived from route
identity, interpolated path params, and serialized `loaderDeps`. Other search
values affect loader identity only when the route includes them in `loaderDeps`.

Matching treats `params.parse`, `validateSearch`, and `loaderDeps` as pure
planning functions. For the same input they must return the same value without
navigating or mutating router/application state. A `loaderDeps` result and its
serialization hooks must also be side-effect-free. These callbacks may be
evaluated more than once; supporting reentrancy from them would add runtime
ownership checks to every planning step without representing a supported use.

### Contextualized

Contextualization walks parent to child. For each route it:

1. computes route context from the completed parent context,
2. handles params/search validation,
3. runs the route's `beforeLoad`, when defined, and
4. merges the result before moving to the child.

This serial order guarantees that child route context, child `beforeLoad`, and
child loader context cannot observe a partially completed parent guard.

Route context is synchronous in the public type contract. Its own contribution
is cached on the match as `_ctx`, and match identity includes route identity,
path params, and `loaderDeps`. A same-ID cache hit may therefore reuse that
route-local result, including one produced by a completed preload. The merged
context is still rebuilt parent-first from the current parent's merged context,
the route's `_ctx`, and the current `beforeLoad` result. Reusing `_ctx` must never
reuse an older merged context or `beforeLoad` contribution.

Server requests have fresh matches and execute route context normally.
Hydration executes each accepted route context locally, stores its `_ctx`, and
then merges transported `beforeLoad` output. Every normal client lane,
including every preload, performs its own contextualization and `beforeLoad`
chain.

### Reduced

On the client, eligible loaders, lazy route options and component code start
concurrently. On the server, loaders and lazy route options settle together;
the components of the visible matches are prepared afterwards. Reduction turns
their outcomes into one terminal semantic lane and one cutoff.
No task publishes semantic or presentation state while reduction is in
progress. An eligible successful client loader may independently enter the
off-screen cache at settlement; that admission neither accepts the lane nor
selects its terminal outcome.

### Projected

After semantic reduction, client asset hooks derive `meta`, `links`, styles, and
scripts from the final lane. Server projection additionally derives response
headers. Projection cannot replace the selected loader/before-load result.

Only an owner that remains current after projection may publish.

## Client planning and the single writer

Planning is intentionally separate from transaction installation. Lifecycle
events and route execution callbacks can synchronously reenter the router.
Planning callbacks used for params, search, and loader-key derivation are the
pure functions described above and do not create a second reentrancy boundary.

A planning controller is installed before `onBeforeNavigate`, `onBeforeLoad`,
and matching, invalidating an older synchronous plan. The planner checks its
authority after supported reentrant callbacks and before installing a
transaction. A stale plan exits without installing a transaction or altering
semantic state.

Once planning succeeds, the router installs one `_tx`. The transaction owns:

- the destination and its private matches,
- one lane cancellation controller,
- redirect depth for the chain currently being executed,
- the copies of stale matches that its background refresh fills, and
- the running loaders it may still join.

`LoadTransaction`, loader outcomes and tasks, and the pending session are
labeled TypeScript tuples. They are deliberately not runtime state machines:
the labels make each slot type-safe for maintainers, while the compact runtime
shape avoids repeating property names throughout the client loader. Changing a
slot means updating the tuple declaration and every typed consumer together;
it must not introduce a second owner or completion signal.

Completion has one promise for the whole router, `_settled`. Every commit and
every load waits for it, and it resolves when a load ends that no other load has
replaced, whether that load committed, was canceled by its own hook, or threw.
The load that threw rejects its own caller. A replaced load never touches the
promise: its callers wait for the successor, not for the work it left behind.

React throws `_settled` from a pending match to retain the Suspense source tree.
That does not stop the transaction's work. Once the lane has reduced and
projected, its successful destination is published inside the framework
transition; that render acknowledgement then allows the load to end. The promise
is a wait relationship, not permission to publish: `_tx` remains
the only client writer authority.

Redirect depth transfers only through `router._redirects`. `followRedirect`
sets it right before its commit, and the load which that commit starts reads
and resets it before anything else runs. It is not inherited from the previous
transaction: a user navigation that reenters during a redirect starts a fresh
chain even though the redirecting transaction is still alive.

The latest `_tx` remains installed after it settles. Its presence is writer
identity, not a loading flag; public loading state comes from router `status`
and per-match `isFetching`.

Nobody listens to the history while no provider is mounted. Every adapter
therefore calls `openLocation` when it is mounted and has subscribed. It parses
the history entry of that moment and replaces the URL by its canonical form, or
loads the entry unless that is what the latest `_tx`, which can still be
running, or the hydration has loaded. The key in the history state tells two
entries of one URL apart. A hydration that left something open (`_handoff`)
always needs a load, also when one was done before it. In Solid and Vue the
mount effects of the page run before that. When one of them navigates and a
blocker holds it up, the entry stays as it is until the blocker has answered.

Installing a successor ends the predecessor. The successor aborts its controller
and releases everything it still holds: private matches, refresh copies and
reserved loaders. Nothing interrupts the replaced lane. It checks its signal
after each wait and then returns without calling user code, publishing, or
releasing anything. A wait that never settles therefore holds up nobody. The
abort alone is not enough to end a lane: whoever aborts it also releases its
work. That is `loadClientRoute` for a replaced load, `followRedirect` for a
redirect that leaves the app, and `invalidate` or `clearCache` for a preload.

Commit and cache handoff install the accepted semantic/cache recipients before
releasing replaced resources. Releasing the last flight lease aborts a public
signal and can synchronously reenter user code, so an old generation must never
be released while it still appears to be the accepted owner. The committed lane
is also removed from the transaction's private ownership before publication.

Every asynchronous navigation, background or presentation publication checks
`_tx`, or the signal of its transaction, immediately before the write. Per-match
cache admission is not lane publication: it requires the producing lane's
controller to remain live and the cache entry captured during planning to remain
the exact current entry. Neither the committed page nor that entry may hold the
same loader generation: a preload can finish during or after a visit that used
its data, and used data does not become preloaded data again. Navigation lanes
use their transaction controller, while preloads use their independently owned
controller. Private preload redirect continuation uses the active preload entry
as its additional authority.

## `beforeLoad`: execution and hydration

`beforeLoad` context is not a cache.

Client `beforeLoad` only publishes a fetching phase and waits for thenables. A
synchronous return or throw has no observable busy interval and costs no turn:
the next guard runs in the same task. The lane checks its signal before every
guard, which covers a hook that navigates synchronously. A replacement that a
hook queues for a later microtask takes over at the lane's next wait: the guards
that return synchronously have run by then, but no loader has started, because
a loader that lost its last lease is skipped right before it starts.
Promise detection assumes ordinary Promise behavior.

A completed client preload never stores reusable `beforeLoad` output. When its
loader data enters the route cache, the merged context is discarded; the
same-ID route-local `_ctx` may remain reusable. A later navigation rebuilds the
merged context from the current parent and `_ctx`, then reruns `beforeLoad`, even
when it reuses completed loader data.

There is one deliberate exception: hydration.

### Client lanes

Every navigation and every preload rematches and runs its own serial
`beforeLoad` chain. This remains true for identical concurrent preloads and for
a navigation that targets a still-running preload. A call made with
`preload: true` is never accepted as the navigation's call with
`preload: false`; that call's context and control or terminal outcome stay
private to its speculative lane. This does not isolate the normalized outcome of
a same-ID loader flight that multiple lanes deliberately share.

`router._preloads` has no semantic adoption role. Its controller entry owns
cancellation, invalidation, and cache clearing and proves that a standalone
preload remained active through normal settlement; successful removal authorizes
private redirect continuation. Its live lane signal is also the final authority
for cache publication, including the microtask window after a loader outcome has
fulfilled. Loader results remain independently reusable: a completed preload may
seed the match cache, and a still-running preload may donate its same-ID loader
flight after the receiving lane has run its own `beforeLoad` and made its reload
decision.

### Hydration

The server-resolved prefix is authoritative for the initial document. Hydration
therefore restores transported `beforeLoad` output for the accepted prefix
without rerunning it on the client. This applies to the server-rendered prefix
in selective SSR; the unresolved client suffix follows normal navigation
rules.

Hydration is not a general `beforeLoad` cache. Its handoff is valid only for the
first client load, for the history entry and the page that were hydrated, and
while the committed prefix is the one that hydration published; rejection,
another entry or page, invalidation, or any later load returns to normal serial
execution. That first load continues the hydrated lane without matching again and
keeps its transported context while it completes a selective-SSR suffix. A
preload never claims the lane. Frameworks must start the initial client load
before descendant route code can preload; invoking a preload in the gap after raw
`hydrate()` and before that load is outside the supported handoff protocol.

## Loader data, cache entries, and flights

Loader data is designed to be reusable. It is independent from `beforeLoad`
provenance.

### Completed cache entries

Successful loader-backed matches can be cached by match ID. Staleness,
invalidation, `shouldReload`, stale reload mode, and GC policy decide whether a
lane uses that data or requires a loader generation. A discoverable same-ID
flight may satisfy that requirement, including when `shouldReload` returns
`true`. A `shouldReload` that throws is a loader failure of its route. No running
flight can replace it.

Data that is only stale does not reload when a navigation changes the URL but
stays on the page: the committed match with the same ID is a success. A page that
shows a failure, or is hidden by one, does not show its data. The next navigation
refreshes it.

Every eligible successful blocking loader task from a foreground navigation or
preload attempts cache admission immediately after loader settlement. It does not
wait for component readiness, whole-lane reduction, projection, commit, or render
acknowledgement. The cache receives a non-terminal copy with merged context
removed and an additional flight lease; the private lane keeps its own match and
lease until it commits or is discarded.
If a navigation is superseded, a settled cached generation therefore survives
the lane's lease release, while an unresolved loader has no cache owner and is
aborted when its last consumer releases it. Navigation-produced entries retain
normal navigation staleness and GC semantics rather than becoming synthetic
preloads.

Background loader candidates remain private until their exact transaction and
committed base authorize background publication.

It is valid for cached loader data to have been produced under context from an
older `beforeLoad` generation. Loaders are the cache boundary; guards are not.
Likewise, a shared in-flight invocation may have started with another lane's
older context. Only a newly started loader invocation receives the current
lane's freshly built context.

An invalid successful entry may remain in the cache as stale data and preserve
its generation identity, but it can never satisfy freshness and must reload.
Failed, canceled, loaderless, and expired generations do not become reusable
loader-cache entries.

A private client lane can contain independently successful loader generations
when its eventual terminal outcome comes from `beforeLoad`, validation, another
route, or when a descendant is still loading as the navigation is superseded.
Settlement-time cache admission works even below the eventual render boundary
and does not preserve the private parent chain: merged context and `beforeLoad`
output are cleared. Same-ID `_ctx`, loader identity, and successful loader data
remain reusable by design.

Hydration does not run those client loader tasks and admits nothing to the
cache. A transported match that hydration cannot accept, for example because
its route context cannot be rebuilt, loads again in the initial client load.

The dehydrated payload omits `loaderData` when the accepted result is
`undefined`. The client needs no mark for that case: every successful match of a
route with a loader has a loader result, because a failed attempt without data
leaves its match pending.

The cache may deliberately contain a successful generation with the same match
ID as a committed match. For example, a navigation can finish an ancestor
loader and then be superseded while a descendant is still pending, or a private
lane can produce reusable ancestor data before failing below it while an older
committed generation remains visible. Cache-first matching lets the next lane
use that newer loader generation. Its merged context and `beforeLoad`
contribution have been removed; the merged chain is rebuilt from current parents
and same-ID route-local context before `beforeLoad` reruns.

Commit removes the cache entry of every match in the committed lane that is not
pending. Only a failed route or a match below it can still be pending there: the
load has nothing for it, so it must not evict a cache generation with the same
ID. The exception is a pending match that is also `invalid`: its data has to load
again, so an older generation is removed as well. A background publication
removes the entries of the matches that it refreshed.

### Same-ID in-flight work

`router._flights` is the only registry from which a new consumer discovers
same-ID loader work. Every new loader generation registers there, whether it
was started by navigation, preload, or background refresh. A newer generation
replaces the registry entry synchronously. A flight has its own abort
controller; it does not use one consumer transaction's controller as its
lifetime.

The loaders of a lane start together, once all of its matches are planned. A
loader can synchronously start another load, which has to find every flight of
this one. In a navigation without a guard they start at once, in the first
microtask after the navigation has published its new location: the requests do
not wait until the framework has rendered it, for example in all links of the
page. In all other lanes they wait one microtask: a guard can have queued a
navigation, and code that calls `load({ sync: true })` or `preloadRoute()` goes
on before a loader runs. A loader whose flight has lost its last lease by then is
skipped.

Two facts must remain separate:

- registry membership means new consumers may join the flight;
- a lease means an existing consumer keeps the flight alive.

Registry membership owns no lease. A successfully settled generation
may remain discoverable while at least one semantic or cached match owns it. A
non-success outcome removes the exact current flight from the registry as it
settles; existing leases keep that outcome alive only for consumers that already
joined, while later planners start a fresh generation. Releasing the last lease
removes a successful generation only if it is still the current registry entry,
then aborts its controller. Every copied semantic match that retains a flight
must acquire a lease or take over the one of the match it replaces, and every
discarded match must release one exactly once.

A load also leases what it may still join. When one navigation replaces another
with the same match ID, the predecessor lets go of its loader before the
successor has finished `beforeLoad` and decided whether to use it. A transaction
therefore starts by leasing the flights that new consumers could join for its
match IDs at that moment, whoever started them (`reserved`). This decision does
not depend on public `isFetching`.

These leases end as soon as the lane has planned its loaders. Flights that it
did not join and that nothing else uses leave the registry and are aborted. A
lane that fails before that point ends its reservation in the same way. When a
lane is replaced, its successor first takes its own leases and then releases all
of the old lane, so only the flights that the successor may join survive. A
redirect within the app is replaced like any other load: the loaders of layouts
that both destinations share keep running. A lane without `beforeLoad` plans
before contextualization yields; an asynchronous `beforeLoad` extends the
reservation until it settles. Preloads reserve nothing. An explicit
`shouldReload: false` declines the flight, while invalidation removes discovery
for selected IDs before starting the replacement load. A flight that fails while
it is only reserved ends at once: nobody waits for its outcome, and the lane
starts a fresh generation.

Releasing a set of matches is deliberately two-phase. First every outgoing
match drops its `_flight` lease and every generation without another lease is
removed from the discovery registry. Only after the entire outgoing set is
detached are the collected flight controllers aborted. Do not interleave one
flight abort with detaching later matches in the same replacement: an abort
listener can synchronously reenter, and that load must observe every logically
removed lease and registry entry as already gone.

A successful accepted match may keep its lease after the loader promise has
settled. This keeps the loader's public `AbortSignal` alive for that semantic
generation. The signal aborts when the last active or cached owner is replaced,
unloaded, expired, or discarded; promise settlement alone does not end it.

Loader error normalization, including route `onError`, runs once while a match
still leases the exact flight. The terminal flight leaves the discovery
registry before normalization, so a navigation reentered by `onError` starts a
fresh generation. Releasing every match before a late rejection makes the
generation semantically discarded; abort-triggered rejection must not call user
error hooks. This is an ownership check, not a separate cancellation flag. A
loader that aborts its own flight controller while its match remains owned can
still fulfill or reject normally.

A planned match holds only the lease for the accepted generation copied from
cache or committed state. After `beforeLoad` and `shouldReload` decide that a
loader will run, it may synchronously acquire the registry's latest different
same-ID generation. It never reacquires its own accepted generation merely to
avoid a requested reload. A blocking reload replaces the accepted lease with the
donor and hands the old one to the reservation, so nothing is aborted in the
middle of planning; a background reload keeps accepted data visible and gives
the donor lease to its private candidate. This one lookup covers work started by
active preloads, navigation, and background refresh without scanning those
owners.

Active preload flights need no special handoff. Their speculative matches keep
positive leases until the preload settles or is canceled, so another lane can
discover and acquire the flight without adopting the preload lane.

Consumers already joined to one loader flight observe its single normalized
outcome, including error and not-found. A replaced lane loses its lease and
ignores that outcome; the other consumers do not notice. A non-success flight
retires from discovery at settlement, so only lanes planned afterward retry.
Redirect remains control flow and is never cached as loader data.

### Semantic parent chain

`parentMatchPromise` represents the semantic parent generation, not merely the
currently displayed parent.

This distinction is essential for mixed reload modes. If a parent is refreshing
in the background while a child reloads in blocking mode, the child borrows the
fresh parent candidate. The final lane must not combine fresh parent data with
child data derived from the stale visible parent.

The same semantic-parent chain is used by blocking and background loader work.
Task arrays track readiness/outcomes; they are not a second parent authority.

### Components and lazy route options

There is no router-level component-promise cache. The browser module cache and
framework lazy-component machinery already cache loaded JavaScript.

Lazy route loading retains only the authority needed to install lazy route
options, ignore obsolete HMR settlements, and retry failed imports. It is not a
general JavaScript-module cache.

Lazy option installation has one route-owned promise. Success installs options
only while that promise is still the route's owner. Rejection clears the owner
so a later load can retry, and development refresh can clear ownership so an
obsolete import cannot install options afterward.

Normal component readiness is part of route readiness, not merely an asset
prefetch side effect. Client loader and normal component work may run in
parallel, and a match that is not on screen becomes successful only after both
are ready.
A `pendingComponent` that a client lane installs from lazy options can be shown
as soon as its own code is ready, without waiting for the normal component. This
does not require retaining a component promise on the match: the route's
lazy-option owner and the framework/module loader provide the necessary work
identity.

An error or not-found view can be declared in a `route.lazy()` file. Before a
match is chosen to display a failure or an unknown URL, client, server and
hydration therefore import the missing files of the routes that can display it.
Otherwise the view would depend on which files an earlier visit or request has
imported. When no file is missing, the choice is synchronous. A file that cannot
be imported at this point has no view to offer; it does not replace the failure.
The component of the selected view is then prepared before the lane commits.

## Outcomes and failure selection

Internal work normalizes returned and thrown values into a small closed set:

```text
success | error | not-found | redirect | skipped (server only)
```

Redirect and cancellation are control flow, not committed match statuses.
Error and not-found are terminal semantic outcomes assigned once during
reduction.

Returned and thrown redirects/not-founds normalize identically. Only an error
invokes route `onError`; if `onError` throws, its value is normalized again and
may itself become an error, not-found, or redirect.
Client and server lanes build a route redirect while its source route still owns
the outcome. A redirect that cannot be followed, including one past the
redirect limit, therefore becomes that route's error and reaches its `onError`
once. A successful client target travels with the redirect so navigation does
not run functional updaters twice.
Client loader flights retain the raw redirect because a flight can be shared.
Each consuming lane materializes that redirect against its own location and
policy before exposing the lane-owned task outcome to settlement and reduction.
The redirect object itself is not copied: the lane writes the location it starts
from, and the URL of a destination that loads a document, to the thrown redirect.

`redirect()` returns an instance of a private class with a registered symbol on
its prototype, not a plain object. Query caches and serializers copy a plain
object without that mark. A guard that caches its redirect would then let the
user through, and a rejected promise would send the headers of a redirect to the
browser. An instance is left alone by the former and refused by the latter.
Router cancellation and request abort bypass `onError`. Aborting the
`AbortController` exposed to a loader is not by itself proof that the router
discarded the work: a still-owned loader may fulfill or reject afterward, and
that settlement is normalized normally. On the client, zero flight leases prove
that an aborted generation was discarded. On the server, the request signal
proves request cancellation, while the already selected failure/control outcome
proves that an aborted descendant is obsolete. The server calls such a
non-result `skipped`; it is not a publishable terminal state. The client needs
no outcome for it, because a lane that was replaced does not look at what its
waits return.
The transaction controller exposed to client `context` and `beforeLoad` is
router-owned; route code may observe its signal but must not abort it. An aborted
client lane has therefore already lost writer authority to a successor, which
owns its remaining work, presentation and completion.

The client and server use the same failure selection and placement rules.

### Serial phase

Route context, validation, and `beforeLoad` run parent-first. The first terminal
serial outcome stops descent.

A serial error or not-found chooses the match that displays it as soon as the
lazy route options down to the throwing route are installed. Loaders run for the
matches through that displaying match, but never for the throwing route or
anything between the two: those matches are not rendered. A failure
of one of the loaders that did run replaces the serial failure, because it is
closer to the root. A serial redirect or cancellation starts no loader work.
The failure does not wait for stale data: a layout above it that still shows
older data refreshes in the background, as on any other navigation.

### Parallel loader phase

Eligible loaders and lazy route options start concurrently and settle
together. Among the errors and not-founds, the failed route closest to the root
wins: nothing beneath it is visible, so a deeper failure cannot be displayed.
The choice does not depend on settlement order or on older data that the
failed route still holds. A failed `route.lazy()` import is the load error of
its route and takes part in the same choice.

A redirect is control flow. It wins from any depth and ends the wait as soon
as it settles, even after an ancestor loader has already failed. An error or
not-found does not cancel already-started descendants before all work settled,
so a later descendant redirect can still win. A background refresh of a match
that the committed lane does not render is ignored. The client retains the full
structural branch and releases only work that no accepted semantic or
background candidate owns; the server aborts work below the selected boundary.

Loader settlement does not immediately make each error or not-found terminal.
This lets already-started descendants settle, allows a descendant redirect to
remain control flow, and gives reduction one place to choose the terminal
failure that will be published. Until then a match that failed keeps waiting for
what the failure did not deliver, so it stays `pending`: it is not rendered,
pending UI does not move past it, and a child that reads it through
`parentMatchPromise` does not take it for a success. A match whose guard failed
becomes pending as well, even if it has data, because its context is incomplete.
A match whose loader failed is marked `invalid: true`. If it is on screen or
refreshes in the background, it stays as it is, but its data has to reload rather
than become fresh cache data.

Reduction installs the selected failure on the match that displays it, once the
code of the view is there. When that match is an ancestor, the failed match
itself is `pending`, whatever hook failed and whether it has data or not. After a
failed loader the next load of the route is therefore a blocking one: old data
cannot replace the fallback before the retry has settled. After a failed guard,
data that is not invalid comes back from the cache. `parentMatchPromise` resolves
with the parent match as the lane holds it.

On the server the failed match keeps the status from matching: `pending` for
every route with a loader, a guard, a route file or a component with a `preload`.
Any other route, for example one whose `validateSearch` throws, is a hidden
success there. Hydration matches again, so the browser starts with the same
status although hidden matches are not transported. Only a route whose file could
not be imported can differ: on the server it can be a success.

No error-over-not-found sort is performed. Both kinds of failure search for an
explicit handler starting at the source, or at the route a not-found targets
when that route is the thrower or one of its matched ancestors. Any other
target falls back to the thrower. `false` counts as no handler. When no route
on the path has an explicit handler, the router default or the built-in view
is displayed at the start of the search.
A healthy handling ancestor stays successful and renders the fallback in its
outlet (`_outlet` names the kind of failure), even for an undefined payload. That
fallback has no outlet of its own: an `<Outlet />` in it would display the same
match again. The outlets of another router in it work. A failed route or
explicitly targeted non-root handler is replaced. An `<Outlet />` in that view
renders the page below if the page has loaded, and no pending UI, because nothing
loads any more. The result of the search stays on the failure for the rest of the
load: a file that could not be imported before the choice and is imported later
cannot move the failure to a layout that has not loaded its data.

A placed failure is not thrown again, so no error boundary of the framework sees
it. The client reports it to `onCatch` of the displaying route or to
`defaultOnCatch` when it publishes the matches that display it: at a commit, after
a background refresh that has failed, and at the end of a hydration that leaves
nothing to load. The callback runs in a microtask of its own, because it can throw
or navigate, and finds the failed page in `router.state`. Solid runs it inside of
the transition that shows the page, because the state changes for the rest of the
app when that transition ends. Nothing is reported for a preload or for a load that
is replaced before its commit, because nobody sees it.

A global path miss is terminal by `_outlet` even when the selected match
remains successful and has no error attached. An explicit not-found reduced to
root also attaches its error there. Both forms cap rendering and hydration and
produce a 404 response.

An unknown URL is handled like a `notFound()` of the deepest matched route that
can have children: a route without children has no outlet that could render the
view. Matching marks that route, or the root when `notFoundMode` is `'root'`.
Client and server move the mark before the serial phase, and hydration does so
before it accepts the server's matches: they import the missing route files down
to the marked route and then search for the match that displays the miss, like
for a thrown `notFound()`. Serial hooks below that match do not run and no loader
task starts there, while the complete structural branch is retained.

### Chunk readiness

Lazy route options are part of the loader phase: their import settles with
the loaders, a failed import is the load error of its route, and its `onError`
can throw a redirect or a not-found. Options that are already installed are
read synchronously and add no promise.

A layout that hosts a child's fallback must load even for a 404. The fallback
component and the components of the matches above the cutoff are prepared
together before the lane commits. The view for an unknown URL is known before the
loaders start, so its code loads together with them. Components below the cutoff
are not waited for.

Component preloads are readiness hints, not route hooks. Observe the promises
immediately, but leave import errors to the component when it renders. A
component preload cannot select a different handler or redirect a load.
On the server, prepare pending UI for visible layouts, including a healthy
handler: rendering that layout can still suspend above its outlet. The first
match left to the client gets its pending component prepared as well.

On the client, lazy/chunk readiness starts independently of loader completion,
and everything that arrives asks for pending UI again. A `pendingComponent`
installed by lazy options can therefore become the visible boundary while an
eager loader is still unresolved.

### Projection errors

Client `head` and `scripts`, plus server `head`, `scripts`, and `headers`, are
decorative with respect to route control flow. They run only after semantic
reduction. Rejections are logged and swallowed; they never replace the chosen
loader/before-load outcome or trigger another boundary-selection pass.

The implementation should stay this simple. If a proposed fix requires a new
error candidate list, ranking pass, boundary score, or convergence loop, it is
almost certainly rebuilding the discarded complex architecture.

## Terminal commit and lifecycle

A successful client lane remains private through projection. At commit, one
framework transition publishes semantic matches, cache changes, and route
lifecycle callbacks.

The client order is:

1. publish final matches/cache and run `onLeave`/`onEnter`/`onStay`,
2. emit `onLoad`, then `onBeforeRouteMount`, while the transaction is current,
3. wait for the framework transition acknowledgement to settle,
4. publish `resolvedLocation` and `idle`,
5. emit `onResolved`, and
6. emit `onRendered` only if the acknowledgement was `true` and the same
   transaction is still current.

Each reentrant callback can start another navigation. Checking that the
transaction is still current after each publication boundary suppresses stale
later events. In particular, an `onResolved` navigation suppresses the old
transaction's `onRendered`.

An error in a route lifecycle callback is thrown again in a microtask. It is an
uncaught error that stops neither the other callbacks nor the load. All `onLeave`
callbacks run before callbacks for retained or newly entered routes; the relative
ordering of `onEnter` and `onStay` is not a public contract.

On the server, a render result publishes the final matches before running
`onEnter` for each active route, and an error in one of them rejects the load.
There is no previous navigation to compare against, so `onStay` and `onLeave` are
client-only. A redirect publishes no matches and runs no route lifecycle
callbacks.

Client and server state keep the complete structurally matched branch.
The active lifecycle ends at the first error or not-found boundary, inclusive.
Renderers derive the visible prefix from match status, and projection stops
after the terminal match. SSR transport can serialize just that prefix because
the client reconstructs hidden descendants without executing them.

### Scroll positions

The page moves to its scroll position on `onRendered`. Every load emits this
event, but a load that is no navigation, like `invalidate()`, must not move what
the user has scrolled. `_scroll.p` therefore holds the statuses of the page that
is on screen in its position, and the failures that its layouts show. The page
only moves after a reload when they have changed: it appears after an error, or
after pending UI, which sets `_scroll.p` to `false`. An empty string asks for a
move to the location on screen, for example after a click on a link to it. It is
unset until the first page has rendered. A page that is hydrated is already in
its position by then, so nothing moves unless a navigation came first.

With restoration, `_scroll.s` collects what has been scrolled. Its live positions
are saved when a load starts and again when the next page replaces the old one,
so going back returns to what was last on screen. Nothing is saved while pending
UI is on screen, because the browser moves everything that is longer than its
content. The same applies to a page that navigates while it mounts, like
`<Navigate>` does: it is on screen, but the next load still starts from the page
before.

## Pending presentation

Pending UI is presentation, not partial semantic commit.

A match of a client lane is `pending` as long as its `beforeLoad`, the data of a
blocking loader, its route file or the code of its component is missing. The
first pending match is the only candidate. Its route or the router default must
provide a pending component, and its effective `pendingMs` must allow
presentation. Core does not skip an ineligible ancestor to expose an unrelated
deeper fallback.

A match that is on screen as a success when a load starts stays there while its
`beforeLoad` or a blocking loader runs again. This also holds in a presentation
that is not committed, such as a layout above the pending UI of its page.
`isFetching` exposes that work without replacing its rendered UI. A different
match ID, or a match below one that shows a failure or pending UI, is not on
screen and remains eligible for pending UI. So does a match that
`invalidate({ forcePending: true })` selected.

A failure is only placed once the code of its view is there. Until then the failed
match is pending like any other: it can show its pending UI below the layout that
is going to display the failure, and a layout that is on screen stays. After that
nothing in the lane waits any more, so a failure never makes room for pending UI.

The match that displays an unknown URL follows the same rule. When it is on
screen, the page that the user leaves stays in its outlet until all guards have
passed, its own blocking loader is done and the code of the not-found view is
there.

Components read the route context, and every lane builds it again, one match
after the other. So no lane is presented below a match whose guard has not
passed: a failed guard leaves its match pending, and no pending UI is offered
while the route files load that can name the match for an unknown URL, because
the guards run after that. While the route files load that can name the match for
a failed guard, the first match that is not ready can already show its pending
UI. Until then the failure belongs to the route whose guard failed, so a mounted
route above it stays on screen.

A pending component can have code of its own, which its `preload` loads. Core asks
for it as soon as the match becomes the candidate, so that code can arrive during
`pendingMs`. The code of a page is requested before that of its pending
component. If the code is missing when pending UI is due, the component is shown
in a task after that code has settled, so a page that arrives with the same chunk
commits first. Until then the screen stays as it is: rendering the component
earlier would suspend, and the fallback of a parent would replace a layout that
is on screen. On the first load of a client-only app, the layouts therefore
appear together with the pending component.

When pending is offered:

- the owning transition takes a snapshot without leases of the complete
  destination lane when its callback runs, so a deferred callback includes
  guard or loader work that started after scheduling;
- the selected boundary is marked pending;
- descendants remain observable in state; and
- the renderer stops at the boundary.

There is one pending session in `router._pending` and one absolute deadline:

```text
reveal deadline -> exact render acknowledgement -> minimum-visible deadline
```

A session belongs to one match ID and ends when a load commits. A load that is
replaced or redirected leaves it to its successor, which either takes it over or
selects another match and starts its own. A timer that fires for a replaced load
does nothing.

The session also remembers the pending component identity. An active client
lane loading a lazy route chunk can install a more specific `pendingComponent`
after the default fallback has already rendered. Once its code is there, core
offers the same lane again so the framework can replace the fallback without
creating another pending session or deadline.

The reveal deadline is anchored to the transaction's lane-level `startedAt`.
Discovering lazy pending options later, advancing to another boundary, or
retrying the offer does not restart `pendingMs`.

An invalid match whose committed version with the same ID is not a success does
not wait for `pendingMs`. Its pending UI replaces a failure, or
`invalidate({ forcePending: true })` asked for it. Invalid data alone is no
reason: a cached page that is visited again waits like every other page.

A fallback appears in a task of its own, also when its deadline is already past.
Data from a cache and code that is already there can still come as promises, for
example with an async loader or Solid's `lazy()`. A load that ends in the current
turn therefore commits first. Otherwise the fallback of a finished page would
hold that page back for `pendingMinMs`. A match whose fallback is already on
screen gets a more specific one in the current turn, unless the code of that
one is missing.

The first page of an app is the exception: nothing is on screen that could stay.
Its fallback appears in the current turn, because React renders it before the
browser paints. A task later the browser could paint an empty page first.

`pendingMinMs` starts only after the framework confirms that the pending
publication rendered. A deferred callback that lost ownership cannot install
its snapshot or start a minimum, even if the adapter settles as rendered. The
minimum also holds when a layout above the pending match then displays a
failure.

Core considers actual non-success matches and an exact pending presentation in
route order. A match hidden below a displayed failure is not presented, even
when it is still `pending`. An earlier boundary without pending UI does not
replace a deeper fallback that is already painted, and does not shorten its
minimum. Once the deeper boundary is the first unresolved one again, core
publishes the lane of the current transaction there, but the minimum does not
start again. A fallback that was never shown keeps its reveal deadline.

Hydration or a redirect can leave an already visible pending presentation
without a pending session that owns its original acknowledgement. When there is
no competing semantic boundary, core conservatively treats that presentation as
rendered and starts its minimum from the takeover time instead of delaying its
reveal again.

A successor may take over timing only when its selected boundary has the same
match ID. It keeps the existing deadline but republishes a full snapshot from
the successor, so pending UI cannot show stale search, params, or context from
the superseded navigation. Normal route matches preserve position with their
IDs; the deprecated relocatable `notFoundRoute` is not given separate positional
session identity. Changing the selected boundary discards the old session.

## Exact framework acknowledgement

`startTransition` returns a promise whose boolean result has a precise meaning:

- settlement means the framework transition can no longer block navigation
  completion;
- `true` means the exact requested match publication rendered;
- `false` means core must finish without emitting `onRendered` or starting a
  pending minimum based on that publication.

Framework transition wrappers are controlled adapters. Supersession settles an
older acknowledgement as `false`; core does not retain a prior presentation or
install a compensating restoration path for wrapper failure.

React cannot await `React.startTransition` directly. Its adapter keeps one
router-owned acknowledgement tuple, and `Matches` settles that tuple from a
layout effect. A new expected publication first settles the previous receipt as
`false`, then stores the exact offered array before the transition callback
runs. This ordering matters because publication can invoke a route lifecycle
callback that synchronously starts and publishes a successor navigation.
Installing the expectation after the callback would let the superseded
publication replace the successor's receipt.

An already-settled router mounted into React uses the same acknowledgement slot
for its initial `onRendered` event. There is no outstanding navigation offer:
the layout effect checks the current published array instead. This lets a
background refresh replace a suspended initial render without losing that event.

While a navigation receipt is pending, `stores.published` holds the exact
offered array without reconstructing an equivalent presentation. The layout
effect acknowledges only that reference. A suspended older render can therefore
never satisfy a newer receipt merely because its IDs or statuses look the same.
No generation counter or structural signature is needed.

Solid awaits its transition, and Vue awaits its render tick. Their mount hooks
run after those of the page and emit the initial `onRendered` event of an
already-settled router.

React assumes one provider and one router. Keeping the tuple on that router lets
the render tree and core share the exact same receipt without component-local
generation state, structural signatures, or router-swap machinery.

Every core write passed to `startTransition` must notify the published matches
store even if much of the lane is structurally reused. Suppressing the write can
strand the acknowledgement promise.

## `isFetching` and background reloads

`isFetching` is public presentation state. It is observable during asynchronous
`beforeLoad`, normal loaders, and background loader refreshes. A phase change
replaces the match in `stores.matches`, not in a previous snapshot or in the
renderer's publication. The committed match changes its phase together with the
presented one, so the filter of an invalidation sees live progress. A load ends
the phases that the load before it left behind. While the next page suspends in a
Solid transition, the Solid adapter writes phases inside that transition: a
write from outside would replace the matches of the next page with a list that
was derived from the page still on screen.

For a foreground navigation this means the destination match exposes its phase
once the destination lane is presented. Before pending publication, a
destination-only match remains private; a same-ID source match can be reconciled
to the active phase earlier. Background reloads operate on the already
presented lane and therefore expose their phase immediately.

A background reload keeps successful loader data visible while a private
candidate runs. The full presented lane remains installed and the affected
match reports the active phase. Completion clears fetching state whether the
candidate publishes, fails, or is superseded. A successor may join its loader
flight, but never adopts the private candidate lane.

Background loader and chunk work may begin and settle while the foreground
publication renders. Background reduction, projection, and publication do not
start until the foreground transition acknowledgement settles. A fast refresh
therefore cannot replace the exact generation that the framework still needs to
acknowledge.

When background tasks exist, the lane returns the function that finishes the
refresh. The transaction calls it after the foreground acknowledgement, so a
refresh that already settled publishes at once. The function checks ownership
itself; holding it does not grant permission to publish or define when the lane
is complete.

Background work starts from an exact committed base. Before projection it uses a
fully private lane, including clones of untouched matches, so asynchronous asset
hooks cannot mutate committed objects without a store publication. The clones
hold no leases of their own. Once published, they take over those of the
matches they replace.

Final background publication requires that the transaction is still current.
Whatever else replaces the committed lane starts a load, and that load ends this
one. The entire staged lane is then discarded; the new load has already released
its candidates. A successful background publication takes them out of the
transaction and replaces the semantic/presented lane atomically but does not
change location, foreground status, or foreground navigation lifecycle events.

Foreground completion does not join background publication. After the
foreground acknowledgement, the refresh continues independently and may publish
before or after `resolvedLocation`, `idle`, and `onResolved`. Active work
remains publicly observable through `isFetching`; any later publication still
requires the check of the transaction.

An error or not-found from background work also stays private through reduction
and projection, then may atomically replace the successful base with the full
matched branch carrying its terminal boundary. Hidden descendants retain route
membership, so background publication does not synthesize leave/enter lifecycle
events. It is not published incrementally.

Background redirects use the same control-flow and ownership rules as foreground
redirects. A losing background lane cannot redirect. The redirect of a match
that the page does not show is ignored: the match keeps its stale data and loads
again once it is shown.

## Invalidation, cache clearing, and development refresh

Invalidation creates a new semantic generation and reloads through the normal
transaction path. It does not turn `stores.matches` into a planning lane.

Filtered invalidation evaluates committed, cached, active-transaction, and
active-preload matches and collects the selected match IDs. Every committed and
cached generation with one of those IDs is replaced by an invalid copy, which
takes over its flight lease. The loader discovery entries are detached, and
matching active preloads are retired with their matches, before the superseding
load starts. This prevents older speculative work from clearing the stale mark
or publishing fresh cache data; the lane signal remains the publication fence if
its loader outcome already fulfilled. A retired preload resolves with nothing
once its current wait settles. Unselected preload lanes remain active. This
ID-wide rule prevents a cache-first or in-flight same-ID generation from
escaping invalidation merely because a different generation was the one passed
to the filter. Route context retains same-ID cacheability across this
replacement and needs no separate invalidation marker.

Invalidated successful data may remain visible until pending or terminal
publication, depending on reload mode. Error/not-found generations reset through
the same loading protocol rather than becoming cache successes.

An invalidated match that refreshes in the background stays invalid until the
refresh is published. When another load comes first, it takes over the running
loader, or the loader runs again on the next visit of the page. A redirect brings
no new data: when a refresh redirects to a page below the same layout, the loader
of the layout runs again for that page. A preload does not treat a match as
invalid while the page refreshes it, so a child is preloaded with the data that
is on screen.

Cache clearing first snapshots every selected cache match and active preload so
a throwing public filter changes no authority. It then prunes both authorities
and releases every discarded match lease together with the reservations that the
current load has for the same flights: a navigation that still runs its guards
must not join a cleared loader. Only after all leases and discovery entries are
detached does it abort the collected flight and preload-lane controllers. A
public loader signal can synchronously reenter from its abort listener; that
reentrant load must observe the cleared authorities and every removed lease as
already detached. Unselected concurrent preloads and reservations keep their
flights discoverable, and every later cache
admission must still have a live producing-lane signal and pass the per-match
cache-entry identity check captured during planning. Cache clearing does not
cancel the current transaction, so an active navigation loader that settles
afterward may establish a new cache generation. Invalidation is the API that
replaces active semantic generations.

Development refresh is an ordinary load that finds nothing to use again. Before it
starts, all loader flights leave discovery, active preloads and cache entries are
discarded, and the committed matches are replaced by copies without an ID and a
success, so the params, context, loader data, or projected assets that the old
code made cannot seed any later lane. The page on screen stays. The new array
also refuses a hydration handoff.

Everything after that is what a navigation does: a refresh replaces a navigation
that still loads, another load that replaces the refresh runs or joins loaders of
the new code, and so do preloads that start meanwhile.

## Speculative preloading

A preload uses the same match, contextualize, reduce, and project phases as
navigation, but it never becomes `_tx` and never publishes match presentation.

Its match/cache ownership effects are limited to:

- joinable same-ID loader flights; and
- individual successful preload loader generations entering the loader cache as
  they settle.

A preload can also install durable lazy route options through the separate
route-chunk owner described above. That is route definition readiness, not
authority over a completed match lane or `beforeLoad` result.

Preload lane-local matching, route context, validation, cancellation, and
`beforeLoad` outcomes do not become authority for another preload or a later
navigation. Consumers that join its same-ID loader flight nevertheless share
that flight's normalized outcome. After a normal standalone preload redirect,
the private chain continues only if that lane's controller was still present and
was successfully removed from `_preloads`; replacing an unrelated `_tx` does not
suppress it. The chain remains depth-bounded, never follows `reloadDocument`,
and never publishes presentation or history.

The public `preloadRoute` result describes the speculative lane, not merely its
cacheable subset. An error or not-found therefore resolves with the terminal
match array while any eligible successful loader generations can still enter
the cache. Cancellation or control flow that does not yield a reusable lane can
resolve `undefined`.

Each preload loader task uses the shared settlement-time cache admission rule:
it compares the current cache entry for its match ID with the entry captured when
that task was planned. It cannot overwrite a cache generation installed since
that plan. Admission does not wait for whole-lane success. A distinct successful
generation may coexist with an older committed same-ID generation; this changes
future planning precedence, not current presentation. A preload that shares the
loader of a stale cached page with the navigation to it admits nothing once that
navigation committed: the commit removed the entry the preload was planned with.
Otherwise the visited page would be as fresh as a preloaded one.

`preloadRoute` also works on a server router. It runs the same speculative
protocol with `preload: true`, returns its matches, and does not replace the
request's location, committed lane, or presentation. The request's own load
does not take over that work: it uses the request-local server lane, runs its
loaders itself and calls its hooks with `preload: false`.

## Server loading and request lifetime

Each SSR document request gets a fresh router and one `router.load()` call.
Requests can share route definitions, but not the router. Matching routes or
preloading them does not count as a document load. Parallel route loaders and
deferred work belong to that one load.

The server does not need the client `_tx` coordinator. It still uses the same
semantic phases, context ordering, outcome normalization, failure selection
and placement, parent promises, and projection behavior. It has no cache,
staleness, flights, pending timing or background refresh: every match is fresh
and every loader above the lane's cutoff runs once.

Each server match gets the public controller passed to its callbacks. The
request signal—not the mere fact that a callback aborted that controller—is the
request-liveness authority. The lane checks it after every `await` and before
it treats a thrown value as a route failure. A request abort cancels the whole
lane. A loader error or not-found does not abort already-started
descendants before selection, so a later descendant redirect can still win.
After selection, applying the terminal boundary aborts the hidden suffix that
the result no longer owns. Redirect aborts the whole request-local lane.

The request signal also governs the surrounding request pipeline. The generic
handler races manifest lookup, route loading, custom dehydration, and the
handler/render callback. Start applies the same rule to entry and router
resolution, middleware, manifest work, and redirect finalization. An abort can
therefore settle the handler during every awaited phase rather than waiting for
user code that ignores its signal.

A raced promise may still fulfill after abort. If that late value owns an SSR
stream, the race disposes it instead of allowing it to regain response or
cleanup authority. Other user promises may continue executing, but after abort
they cannot publish a response or inject SSR output. If cleanup occurs while
application dehydration is awaited, dehydration returns before starting
serialization; injection and serialization completion also ignore later work.

A server result has one of two forms: render status plus matches, or an HTTP
redirect. Redirects short-circuit framework rendering and preserve their real
status, `Location`, and custom headers.

Projection parity is intentional: server `head`, `scripts`, and `headers` use
the final reduced lane and loader data. As on the client, failures are logged and
swallowed.

### Stream cleanup handoff

Until a response is accepted, the request handler owns router SSR cleanup. A
non-stream response, redirect, or failure leaves cleanup with the handler. An
accepted SSR stream transfers that ownership to the response and is immediately
bound to the request signal, so an abort after handoff still disposes it.

Disposal is idempotent and severs router SSR ownership before best-effort body
cancellation. This order matters because a custom or framework stream may ignore
or indefinitely delay cancellation. Replacing a stream response or stripping a
HEAD body disposes the old stream under the same request signal before accepting
the replacement.

Framework renderers connect request abort to their upstream renderer as well as
the router stream transform. Normal completion, downstream cancellation,
request abort, renderer failure, and stream lifetime timeout all converge on the
same cleanup authority; none creates a second response owner.

Once a server lane is accepted for rendering, its match controllers are
registered with that same SSR cleanup authority. They remain live through
dehydration and response streaming so deferred loader work can finish while the
response is active, then abort when the response or stream lifetime ends.

## Selective SSR

SSR policy is the first parent-to-child serial step, before route context,
params/search validation handling, and `beforeLoad`:

- `true` runs server `beforeLoad` and loaders, loads render chunks, projects
  assets, and renders the component.
- `'data-only'` runs server `beforeLoad` and loaders and projects `head`,
  `scripts`, and `headers`, but does not render that route component.
- `false` skips server `beforeLoad`, loaders, and component chunks. The first
  `false` boundary still projects `head`, `scripts`, and `headers` for its server
  shell, then projection stops before descendants that inherit `false`. Route
  context and params/search validation still run, so their errors remain real
  server outcomes.

A parent restriction cannot be relaxed by a child: `false` remains false, and a
`'data-only'` parent caps a child requesting `true` at `'data-only'`.

If a functional `ssr` option throws, the inherited/default policy is established
before calling it. The failure therefore retains the correct boundary
renderability instead of leaving `ssr` undefined. A value thrown by the policy
is an ordinary serial failure of its route: route context and `beforeLoad` of
that route do not run, and its error view reads the context of its parents.

Shell mode resolves and dehydrates the root semantic match while the presented
server lane may include the first client-only pending boundary and its
descendants. This permits server and initial client presentation to agree.
SPA mode writes one such document, the shell, and the host sends it for every
URL (see "The shell of an SPA" below).

## Hydration handoff

Hydration reconstructs server work; it does not run a competing hydration
loader. Its controller is `_preflight`, like that of any load that has not
started yet. Under the framework-supported startup order, `RouterClient`
finishes hydration before mounting the provider that starts the initial client
load, so no client transaction or descendant preload competes with
reconstruction. Core does not enforce that ordering as a blanket guard. A
navigation can supersede hydration by installing a new `_preflight`; a preload
started directly in this gap is unsupported rather than blocked.

A replacement installs itself before aborting the prior controller. The signal
is checked after the application's `hydrate` hook, before every match and before
the publication, so a replaced hydration changes no location, calls no further
`context` hook and publishes no matches. `hydrate()` then waits for the load that
replaced it, and no longer for the page that this load leaves, which can still
need a slow route file. Frameworks mount the application once `hydrate()`
settles, and without committed matches they would mount it without a page.

Once hydration has published, the first normal client load may still need to
continue its lane. Hydration then gives up `_preflight` and installs `_handoff`,
a function that works once. It is not a second completion promise or a general
cache. A lane that needs nothing from the client has no handoff: its controller
stays in `_preflight`, and the next load aborts it like that of any replaced
load.

The client router is fresh when hydration begins. Application `hydrate` hooks
may restore external integration state or update router options, but must not
call router loading or preloading before reconstruction finishes. Core does not
guard those calls; this is part of the supported startup order.

The high-level process is:

1. install serialization adapters and application-dehydrated data,
2. match a fresh candidate lane for the browser location,
3. accept the identity-compatible serialized lane as the ordered prefix
   guaranteed by the document protocol,
4. match by match from the root, copy server loader data, `beforeLoad` context,
   terminal state, and effective SSR policy into the private candidate, install
   the transported effective SSR value on its route so a functional server policy
   is not re-evaluated, and rebuild the route context,
5. prepare the route code required by the accepted prefix, any selected
   terminal boundary and the pending UI of the first open match concurrently; a
   `route.lazy()` file that cannot be imported rejects `hydrate()`,
6. project client `head` and `scripts` through the same projection
   function used after a normal client load, and
7. publish accepted semantic work and the complete structural presentation.

Hydration relies on the framework transport contract. For normal and selective
SSR, the data was produced for the exact document URL by the same route build,
and its serialized matches form an ordered prefix of the client lane. Core does
not compare URLs. Instead, hydration bounds reconstruction to the local lane and
validates every transported position with a compact match ID. Only a shell and a
prerendered page serialize the URL that they were rendered for. Their links show
it, and a shell hydrates with its page.

A mismatch ends the accepted prefix and leaves the local suffix for normal
client loading. A document can be rendered for another URL, for example a static
404 page. When the local URL matches nothing, only the lane through the match
that displays this is accepted. A server lane that is longer without such a
match has no accepted prefix. A terminal server error, not-found, or global
not-found caps
client execution so omitted descendants do not run. The client still creates
those descendants as structurally matched but unexecuted matches. A loaderless
descendant may initially have `status: 'success'`, so status alone does not prove
that hydration ran its context or route hooks. Terminal hydration loads the
chunks required by the selected error/not-found boundary, but not normal
component chunks below it. Neither route context nor projection runs below the
transported boundary.
A route that failed itself remains authoritative even when its effective SSR
policy is `false` or `'data-only'`: route context or validation was still
allowed to fail on the server, so hydration must not turn that outcome into an
unresolved client-only route. Before-load and loader work remain skipped there
according to the server policy. A `'data-only'` layout that displays a
descendant's failure keeps it as well. An `ssr: false` layout in that role is
unresolved like any other client-only route: the client load runs from it and
derives the failure again.

Every executed context, `head`, and `scripts` hook nevertheless receives the
complete locally matched candidate lane. Hook arguments describe structural
membership; the accepted prefix describes execution authority.

If route-context reconstruction fails, hydration commits only the matches above
the failed one. The public presentation still contains the complete locally
matched lane, so a terminal server boundary does not make route membership
disappear while its client reconstruction is retried. The initial client load
continues from the failed match: it calls `context` again and reports a failure
like any other. The guards of the committed matches do not run again. Nothing
that the server sent for the matches below the failed one is used, neither data
nor a failure: they load like matches the server does not know. Only a match that
shows its own failure is kept without its context. A layout that displays the
failure of a descendant still renders its page, so it is retried like any other
match.

For a non-terminal selective-SSR handoff, the semantic committed prefix is the
complete contiguous transported prefix accepted as resolved. The first
`'data-only'` match is the presentation continuation boundary, but it does not
truncate semantic adoption: later transported successful data-only matches are
also committed and keep their server loader and `beforeLoad` results. A `false`,
pending, or otherwise unresolved match is the first semantic continuation
boundary and is not committed. Presentation can still contain the complete
candidate lane and marks its first presentation boundary pending as needed. In
particular, a shorter non-terminal server payload ending in a pending
`ssr: false` match is a valid selective-SSR handoff: hydration accepts the
resolved ancestors, presents the complete local branch, and lets the normal
initial client load execute from that client-only boundary.

For a successfully reconstructed terminal handoff, transport remains
prefix-capped but committed and presented membership use the complete locally
matched branch. Matches below the terminal boundary remain unexecuted and
hidden; they own no transported `beforeLoad` result or loader data. This keeps
public membership and lifecycle stable without increasing the SSR payload or
loading unreachable client chunks. If reconstruction fails, only the accepted
prefix is committed as described above; the complete branch remains
presentation, not semantic reuse authority.

Only the first normal client load may take over the hydrated lane, and only
while the browser is at the history entry that was hydrated, a rewrite still
leads that entry to the same page, the committed array is the one that hydration
published, and the hydration controller is live. The load asks after its public
navigation events, because a listener can navigate, change the history state or
invalidate. It asks instead of matching: it gets private copies of all matches,
the hydration controller, and the number of matches that need nothing from the
client. The first open match keeps the route context that hydration built for its
pending UI, and one signal owns the continuation. Core does not coordinate
speculative work started between raw `hydrate()` and that load; framework
adapters own the supported ordering.

The handoff clears itself before it refuses, and a refusal aborts the hydration
controller, so an abort listener that starts another load cannot claim the lane.
The refused load then matches from scratch with its own preflight controller.

### The shell of an SPA

The shell has the root and the pending UI of the page that it was rendered for,
usually the one at `/`. Its payload only has the root. At any other URL, the
lane of that URL can look different: its page has other pending UI, the root
shows the not-found view, or the root has another match ID because its
`loaderDeps` read the search.

Hydration then restores the lane of the page in the document (`_document`) with
the code above. The root still gets the search and params of the browser's URL,
like in every document. When both lanes look the same, the one of the browser's
URL is restored as usual. The same applies when a rewrite depends on the host
and the browser finds no page at the URL of the document.

The handoff has the same conditions as any other. If hydration restored the lane
of the document, the first load gets new matches for the browser's URL instead
of copies. The root counts as finished. The pending UI of that URL replaces the
one of the document without waiting for `pendingMs`. Without pending UI the
document stays as it is, like the page that a navigation leaves.

At an unknown URL, or when the root has another match ID, the handoff does not
count any match as finished. The first load is then like any navigation that
starts at the page of the document, and also runs the guard of the root.

React hydrates the content of a Suspense boundary later than the rest, and this
load can have published by then. `_shell` keeps the matches of the document for
the outlets and match hooks that hydrate.

All of this is behind `isSpaMode` from `@tanstack/router-core/isSpaMode`. It is
`false`, so bundlers drop the code. Start's plugin resolves the module to one
that exports `true` when the application enables SPA mode.

Generic framework `RouterClient` components signal streaming hydration
completion after the hydration attempt settles, including rejection. This
finally-style handoff allows bootstrap globals to be removed once the server
stream has also ended without stranding the stream on a hydration failure.

Each framework owns one module-level hydration promise for the document. The
SSR protocol provides one global bootstrap and one `RouterClient`; additional
client-only routers use `RouterProvider` and do not independently consume that
bootstrap. The promise deduplicates framework rendering/replay only. It replaces
neither `_preflight` nor `_handoff`.

## Change checklist

The detailed sections above are the source of truth. Use this shorter checklist
to find the failure modes a change needs to test; do not duplicate the full
algorithm here.

### Publication and reentrancy

- Does every asynchronous write recheck its exact owner immediately before the
  write: `_tx`, `_preflight`, `_handoff`, an active-preload controller, or the
  request signal?
- Does a background publication check that its `_tx` is still current? Does
  everything else that replaces `_committed` start a load?
- If an abort, lifecycle callback, or store publication can synchronously
  reenter, are replacement owners installed and discarded resources detached
  before that callback can run?
- Does framework acknowledgement settlement still gate resolved/idle
  completion, with only an exact rendered publication producing `true` and
  enabling `onRendered` or `pendingMinMs`?

### Matches, loaders, and cache ownership

- Are `_committed` semantic state and `stores.matches` presentation kept
  separate? Are match-ID cache compatibility and route-ID lifecycle identity
  also kept separate?
- Does every normal client lane run its own `beforeLoad` chain? Hydration is
  the only completed-work exception; preloads may share loader data or flights,
  but never their merged context, `beforeLoad` result, or control flow.
- Is flight discovery separate from lease ownership? Does every copied owner
  acquire exactly one lease and every discarded owner release it exactly once?
- Are registry entries and all discarded leases detached before any collected
  controller is aborted?
- Do cache admission, invalidation, and clearing preserve the intended
  generation identity, including the rule that an unexecuted descendant below a
  cutoff cannot evict a newer same-ID cache entry?
- Does each child `parentMatchPromise` follow the fresh semantic parent
  generation rather than the visible stale parent?

### Outcomes and presentation

- Do error/not-found selection, required ancestor readiness, component chunks,
  and descendant redirects still reduce to one final outcome?
- Are redirects materialized while their source route owns target-construction
  errors, with shared flights retaining only the raw redirect and each lane
  building its own target once?
- Does a replaced lane end after its current wait without calling user code,
  publishing, or releasing anything? Does the code that aborts a lane also
  release its matches, refresh copies, and reserved loaders?
- Does pending or terminal publication retain the complete structural branch
  while rendering and outputs apply their relevant cutoff, including the
  selective-SSR hydration asset-prefix exception?
- Do pending snapshots own no leases, and do reveal/minimum timing remain owned
  by one transferable pending session?
- Do projection failures remain logged and swallowed, and does `isFetching`
  clear on every success, failure, cancellation, and supersession path?

### Server and hydration lifetime

- Can request abort settle every awaited server phase, and can late work no
  longer publish a response or injected output?
- Does exactly one owner perform SSR cleanup, with router ownership released
  before best-effort stream cancellation?
- Does hydration validate transported match IDs, execute only the accepted
  prefix, retain the complete local branch, and preserve any verified
  `'data-only'` asset prefix?
- Does the handoff check its controller, the history entry and its page, and the
  committed owner? Do framework adapters still obey the no-preload startup gap
  described above?

If a fix fails one of these checks, consolidate ownership instead of layering a
special case on top.

## Testing changes

Tests must assert public behavior, not the internal tuple shape, phase tag,
private promise, timer, or field name used to implement it.

Useful assertions include:

- rendered pending/error/not-found content and the boundary that rendered it;
- the complete public matches array and `isFetching` transitions;
- loader/before-load call counts, contexts, parent promises, and abort signals;
- navigation completion, lifecycle callbacks, and their surrounding router
  events, without asserting a relative `onEnter`/`onStay` order;
- preload/cache reuse observable through user loader calls;
- HTTP status, headers, redirects, and absence of renderer invocation;
- request-abort settlement, late-stream disposal, and single stream cleanup;
- hydration output, completion on rejection, and absence of client reruns below
  server terminal boundaries;
- absence of stale data/assets after supersession; and
- framework acknowledgement tied to the actual rendered destination.

While `_settled` suspends a pending React destination, React may retain the previous
source tree in the DOM but hide it. Pending tests should assert visible user
content, not physical absence of the old route's nodes.

When testing a boundary, give root, parent, and child visibly distinct output.
An assertion such as `/Not Found/` or `/Error/` can pass at the wrong boundary
and is not sufficient.

Run focused category tests while changing the loader, then affected core and
framework unit/type suites, selective-SSR E2E tests for server/hydration changes,
and the bundle-size benchmark for any client runtime change.
