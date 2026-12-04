/**
 * `compileModule()` — phases A–D with the restart loop (README.md,
 * "Pipeline"). A: identify, plan memo lookup, parse (Tier 0), gates,
 * prefetch. B: synchronous planning and freeze. C: per-output edge policy,
 * publication. D: emission on demand.
 */
import {
  OWNED_QUERY_RE,
  deriveId,
  edgeKeyOf,
  identify,
  isCommonJsPath,
  langFromId,
  revision,
} from './identity'
import { parseModule } from './source'
import { ModuleAnalysis } from './analysis'
import { AnalysisPlan } from './plan'
import { EXTERNAL_RESOLUTION, ReadList } from './cache'
import { resolutionRow } from './readers'
import { emitRecipe, substituteSpecifier } from './emit'
import { dedupeEdges, sourceEdges, wholeModule } from './edges'
import { SourceText } from './output-builder'
import { displayPath } from './diagnostics'
import { ExportResolver } from './resolve'
import {
  dependencyPaths,
  isAnalyzableSpecifier,
  planCacheFor,
  resolveForAnalysis,
} from './host'
import { isVirtualId, namesKey, shapeKey } from './facts'
import { count, countFromEnv, countLive } from './stats'
import { exportKeyOf } from './summary'
import { ownEntry } from './strings'
import {
  SELF_CHECKS,
  internalError,
  invariantDiagnostic,
  invariantViolated,
  reportedError,
} from './self-checks'
import { verifyPlan } from './verify'
import { checkServerCode } from './server-code'
import type { CacheEntry, InFlight, Read, Settled } from './cache'
import type { RawSourceMap } from './output-builder'
import type { Diagnostic } from './diagnostics'
import type { Range } from './header'
import type {
  EmitPlan,
  EnvInfo,
  FallbackRecord,
  FrozenPlan,
  OutputRecipe,
  PlanContext,
  PlanEdges,
} from './plan'
import type { PlanKey, SourceIdentity } from './identity'
import type { OutputId } from './rewrite'
import type {
  CompileInput,
  CompileOutput,
  CompilerCaches,
  FileParts,
  HostServices,
  InputSourceMap,
  Planner,
  PlannerPrefetches,
  PolicyContext,
  PrefetchContext,
} from './host'

/** The caches of one compiler session. */
export function createCompilerCaches(
  rawFacts: HostServices['rawFacts'],
  opts: Partial<Pick<CompilerCaches, 'removed' | 'readers'>> = {},
): CompilerCaches {
  countFromEnv()
  const caches: CompilerCaches = {
    plans: new Map(),
    rawFacts,
    removed: opts.removed,
    readers: opts.readers,
  }
  countLive(caches)
  return caches
}

type AttemptResult =
  | Exclude<Settled, { kind: 'plan' }>
  | { kind: 'plan'; plan: EmitPlan }

/**
 * What one request of a host id settled on, read while the request is open
 * (`settleModule`): the module untouched (every gate failed, non-ESM,
 * non-JS id), or compiled (a parse error too). A derived id of an untouched
 * module, or one whose plan has no such output, is compiled to the empty
 * module (`export {}\n`).
 */
export type Settlement =
  | { kind: 'untouched' }
  | { kind: 'compiled'; output: CompileOutput }

/**
 * Settles one host id and runs `use` with the settlement while the request
 * is open: the key stays live (its latest text known) until `use` ends.
 * Gives what `use` returns.
 */
export async function settleModule<T>(
  input: CompileInput,
  host: HostServices,
  caches: CompilerCaches,
  use: (settlement: Settlement) => T | Promise<T>,
): Promise<T> {
  const own = identify(input.id)
  // a non-JS id whose code reaches us as JS (`.vue`, `.mdx`) compiles with
  // Tier 0 only, or in place (`inPlace`)
  const tier0Only = own.lang === null && input.inPlace !== true
  const identity =
    own.lang === null && input.lang ? { ...own, lang: input.lang } : own
  if (identity.lang === null) {
    // no key: nothing the core keeps of it
    return use({ kind: 'untouched' })
  }
  const env = input.env
  const cache = planCacheFor(caches, env.name)
  const key: PlanKey = {
    env: env.name,
    canonicalId: identity.canonicalId,
    configKey: input.config.configKey,
  }
  const rev = revision(input.code)
  const requested = outputOf(identity)
  // the request's text is the key's latest from its arrival on: a request
  // of another text arriving later supersedes it, whatever this one waits on
  // (the key stays live until it ends, so its latest revision stays known)
  cache.begin(key, rev)
  try {
    let out: CompileOutput | null
    try {
      out = await answer(
        input,
        identity,
        tier0Only,
        host,
        caches,
        key,
        rev,
        requested,
      )
    } catch (error) {
      // the one place an internal error becomes one to report
      throw reportedError(
        error,
        tagOf(host),
        displayPath(identity.path, host.root),
      )
    }
    if (out) {
      return await use({ kind: 'compiled', output: out })
    }
    if (identity.derived) {
      return await use({
        kind: 'compiled',
        output: emptyModule(identity, input, requested),
      })
    }
    return await use({ kind: 'untouched' })
  } finally {
    cache.end(key)
  }
}

/**
 * The empty module, the code and map of a derived id whose module has no
 * such output (an untouched module, a plan without it, a file that is no
 * longer a route module). Its map maps nothing (`wantMap`): a map upstream
 * of the compiler does not reach the module through it.
 */
export function emptyModuleOutput(
  path: string,
  wantMap: boolean,
): { code: string; map: RawSourceMap | null } {
  return {
    code: 'export {}\n',
    map: wantMap
      ? { version: 3, sources: [path], names: [], mappings: '' }
      : null,
  }
}

/** A derived id's output when its module has none (`emptyModuleOutput`). */
function emptyModule(
  identity: SourceIdentity,
  input: CompileInput,
  requested: OutputId,
): CompileOutput {
  return {
    ...emptyModuleOutput(identity.path, input.wantMap),
    facts: { marker: null, planners: {} },
    diagnostics: [],
    dependencies: [],
    reads: null,
    output: requested,
  }
}

/**
 * Compiles one host id (`settleModule`'s answer): null when untouched.
 */
export function compileModule(
  input: CompileInput,
  host: HostServices,
  caches: CompilerCaches,
): Promise<CompileOutput | null> {
  return settleModule(input, host, caches, (s) =>
    s.kind === 'compiled' ? s.output : null,
  )
}

/**
 * The output of a request of `key` at revision `rev`, from a plan hit, a
 * compile in flight or its own compile.
 */
async function answer(
  input: CompileInput,
  identity: SourceIdentity,
  tier0Only: boolean,
  host: HostServices,
  caches: CompilerCaches,
  key: PlanKey,
  rev: string,
  requested: OutputId,
): Promise<CompileOutput | null> {
  const env = input.env
  const cache = planCacheFor(caches, env.name)
  const note = await textDiffers(
    cache.get(key),
    rev,
    requested,
    identity,
    env,
    host,
  )
  const noted = <T extends CompileOutput | null>(out: T): T =>
    note && out ? { ...out, diagnostics: [...out.diagnostics, note] } : out

  for (;;) {
    const hit = cache.lookup(key, rev)
    if (hit) {
      count('planHits')
      return noted(emitFrom(hit, requested, input, caches))
    }
    const flight = cache.flight(key)
    if (flight && flight.revision === rev) {
      // another request of this text is compiling it: its outcome answers this request too
      const shared = await flight.settled.catch(() => null)
      if (shared) {
        return noted(emitSettled(shared, requested, input, caches))
      }
      // it threw: its request reports the error, this one compiles on its own
      continue
    }
    // (a request whose text was superseded while it waited compiles for
    // itself: only the latest text's compile is the key's, `settle`)
    const record: InFlight = {
      revision: rev,
      settled: settle(
        input,
        identity,
        tier0Only,
        host,
        caches,
        key,
        rev,
        () => cache.flight(key) === record,
      ),
    }
    if (cache.latestRevision(key) === rev) {
      cache.fly(key, record)
    }
    try {
      return noted(emitSettled(await record.settled, requested, input, caches))
    } finally {
      cache.land(key, record)
    }
  }
}

function outputOf(identity: SourceIdentity): OutputId {
  return identity.derived
    ? `derived:${deriveId(identity.canonicalId, identity.derived)}`
    : 'env'
}

/** How long before a dev compile a file must have been saved for that compile to have read it. */
const DEV_READ_WINDOW_MS = 2_000

/**
 * The warning when another output of this file was compiled from another text
 * while the file stayed as it was: a plugin before the compiler handled the
 * ids differently, typically an id filter anchored with `$` that skips the
 * query of a derived id. Each id compiles from its own text, so their plans
 * can place one binding differently. A save between the two explains a
 * difference too, and that is what the file's modification time rules out; in
 * dev the window leaves room for a text read just before a save. A plan
 * compiled for this output says nothing (no other id's text), and the cost is
 * one comparison per compile, plus a `stat` when the texts differ.
 */
async function textDiffers(
  previous: CacheEntry | null,
  rev: string,
  requested: OutputId,
  identity: SourceIdentity,
  env: CompileInput['env'],
  host: HostServices,
): Promise<Diagnostic | null> {
  if (
    !previous ||
    previous.revision === rev ||
    previous.compiledFor === requested ||
    !host.modifiedAt
  ) {
    return null
  }
  const modifiedAt = await host.modifiedAt(identity.path)
  const settled = env.mode === 'dev' ? DEV_READ_WINDOW_MS : 0
  if (modifiedAt === null || modifiedAt + settled > previous.compiledAt) {
    return null
  }
  return {
    severity: 'warning',
    by: 'core',
    code: 'input-text-differs',
    message: `${tagOf(host)}${displayPath(identity.path, host.root)} reaches the compiler with different code under its module ids: a plugin that runs before the compiler transforms only some of them (an id filter ending in \`$\` skips ids with a query, such as the route's split chunks), so they are compiled from different code and can disagree at runtime. Let that plugin's id filter accept ids with a query (\`/\\.tsx(\\?|$)/\`).`,
  }
}

/**
 * Compiles a key at one revision and publishes its plan (refused when a
 * newer text or a removal came meanwhile: the plan answers its own
 * requests). On a Vite dev server, the reader map's rules: the compile runs
 * again while an event evicted a reader or may have moved a resolution
 * (`epoch`), its text is its key's latest and it is the key's compile in
 * flight (`current`: a later compile of the key runs instead), and
 * publishes only while it owns the key's rows (a later attempt of the key
 * began: that one publishes). An attempt of a text that is not its key's
 * latest takes no rows (they are the latest text's compile's) and
 * publishes nothing: it answers its own request.
 */
async function settle(
  input: CompileInput,
  identity: SourceIdentity,
  tier0Only: boolean,
  host: HostServices,
  caches: CompilerCaches,
  key: PlanKey,
  rev: string,
  current: () => boolean,
): Promise<Settled> {
  const cache = planCacheFor(caches, key.env)
  const readers = caches.readers
  // (the request that started it keeps the key live: `compileModule`)
  const compiledAt = Date.now()
  for (;;) {
    const epoch = readers?.epoch
    const reads = new ReadList()
    reads.reads =
      cache.latestRevision(key) === rev
        ? readers?.begin(caches, key, reads)
        : undefined
    let published = false
    try {
      const result = await runAttempt(
        input,
        identity,
        tier0Only,
        host,
        caches,
        reads,
        rev,
      )
      if (readers) {
        await readers.idle()
        if (
          readers.epoch !== epoch &&
          cache.latestRevision(key) === rev &&
          current()
        ) {
          continue
        }
      }
      if (result.kind !== 'plan') {
        if (cache.latestRevision(key) === rev && cache.holdsOther(key, rev)) {
          // the file's text has no plan: the plan of its old text goes
          cache.delete(key)
        }
        return result
      }
      const entry: CacheEntry = {
        key,
        revision: rev,
        plan: result.plan,
        compiledFor: outputOf(identity),
        compiledAt,
      }
      entry.plan.dependencies = reads.list()
      published = (readers?.owns(key, reads) ?? true) && cache.set(entry)
      return { kind: 'plan', entry }
    } finally {
      readers?.end(caches, key, reads, published)
    }
  }
}

/** A request's output from what the compile of its text settled on. */
function emitSettled(
  settled: Settled,
  requested: OutputId,
  input: CompileInput,
  caches: CompilerCaches,
): CompileOutput | null {
  if (settled.kind === 'untouched') {
    return null
  }
  if (settled.kind === 'parse-error') {
    return {
      code: input.code,
      map: null,
      facts: { marker: null, planners: {} },
      diagnostics: settled.diagnostics,
      dependencies: [],
      reads: null,
      output: requested,
    }
  }
  return emitFrom(settled.entry, requested, input, caches)
}

/** Emits the requested output from a frozen plan (never memoised: emission costs microseconds). */
function emitFrom(
  entry: CacheEntry,
  requested: OutputId,
  input: CompileInput,
  caches: CompilerCaches,
): CompileOutput {
  const plan = entry.plan
  const recipe = plan.outputs[requested]
  const emitted = recipe
    ? requested === 'env' && isIdentityRecipe(recipe, input.code)
      ? // every host passes an unchanged env module through (no map read):
        // no builder run and no word-level map over the whole text
        { code: input.code, map: null }
      : emitRecipe(
          recipe,
          new SourceText(input.code, { lines: input.lines }),
          input.wantMap,
        )
    : emptyModuleOutput(identify(input.id).path, input.wantMap)
  return {
    code: emitted.code,
    map: emitted.map,
    facts: plan.facts,
    diagnostics: plan.diagnostics,
    // read by the webpack-family hosts and by a Vite watch build only, once
    // per compile: computed on demand
    get dependencies() {
      return [...dependencyPaths(plan.dependencies, caches)]
    },
    reads: { key: entry.key, dependencies: plan.dependencies },
    output: requested,
  }
}

/** Whether emitting `recipe` over `code` yields `code` itself (slices covering the whole text). */
function isIdentityRecipe(recipe: OutputRecipe, code: string): boolean {
  let at = 0
  for (const seg of recipe.segments) {
    if (seg.k !== 'slice' || seg.start !== at) {
      return false
    }
    at = seg.end
  }
  return at === code.length
}

async function runAttempt(
  input: CompileInput,
  identity: SourceIdentity,
  tier0Only: boolean,
  host: HostServices,
  caches: CompilerCaches,
  list: ReadList,
  rev: string,
): Promise<AttemptResult> {
  const env = input.env
  count('parses')
  const parsed = parseModule(input.code, {
    lang: identity.lang!,
    path: identity.path,
    sourceType: isCommonJsPath(identity.path) ? 'commonjs' : undefined,
  })
  if (!parsed.ok) {
    return { kind: 'parse-error', diagnostics: parsed.diagnostics }
  }
  const t0 = new ModuleAnalysis(parsed.file, parsed.source, {
    path: identity.path,
    markerSpecifiers: host.rawFacts.markerSpecifiers,
    jsx: host.rawFacts.jsx,
  })
  const cjs = t0.sourceType !== 'module' || isCommonJsPath(identity.path)
  const gateCtx = (p: Planner) => ({
    identity,
    config: input.config.perPlanner[p.name],
  })
  let planners = input.planners.filter((p) => p.gate(t0, gateCtx(p)))
  if (cjs || tier0Only) {
    planners = planners.filter((p) => p.tier === 0)
  }
  const displayFile = displayPath(identity.path, host.root)
  if (planners.length === 0) {
    return { kind: 'untouched' }
  }

  // ---- A: prefetch -----------------------------------------------------------
  const prefetched = new Map<string, unknown>()
  // One answer per fact for the whole attempt, however many reads ask it
  // (a dependency saved between two reads must not reach the plan as two
  // texts): the first read's, which the read list records
  const answers = new Map<string, Promise<unknown>>()
  const once = <T>(id: string, read: () => Promise<T>): Promise<T> => {
    let answer = answers.get(id) as Promise<T> | undefined
    if (!answer) {
      answer = read()
      answers.set(id, answer)
    }
    return answer
  }
  // A Vite dev server's reader map keeps that promise for a file's parts
  // instead: each read is noted before it, and an event that changes a
  // part noted earlier runs the attempt again, so a part first noted after
  // an event reads the file as it is (an answer kept from before the event
  // would be published unwatched)
  const ofFile = <T>(id: string, read: () => Promise<T>): Promise<T> =>
    list.reads ? read() : once(id, read)
  // (a builtin or a runtime scheme is never resolved for the analysis: no
  // entry, no row, nothing a file event asks again)
  const resolveFrom = (
    specifier: string,
    asked: string,
  ): Promise<string | null> => {
    if (
      !isAnalyzableSpecifier(specifier) &&
      !caches.rawFacts.isKnownSpecifier(specifier)
    ) {
      return Promise.resolve(null)
    }
    // A derived output of a file (`?tsr-split=…`, `?tss-serverfn-handler`, …)
    // shares its file's answer, asked from the file's id: no host's resolver
    // reads a compiler-owned query (Start's Rspack resolver is given the
    // importer's directory, the Vite resolvers read its path; conditions and
    // layers are the environment's, one per attempt), and the plan was made
    // from the file's answers (prefetch). A foreign query names another
    // source and stays (`HostServices.resolve`)
    const importer = OWNED_QUERY_RE.test(asked)
      ? identify(asked).canonicalId
      : asked
    return once(`resolve\0${importer}\0${specifier}`, async () => {
      const entry: Read & { kind: 'resolution' } = {
        kind: 'resolution',
        env: env.name,
        importer,
        specifier,
        resolved: null,
      }
      const resolved = (entry.resolved = await resolveForAnalysis(
        caches,
        host,
        importer,
        specifier,
        entry,
      ))
      list.record(`resolve\0${importer}\0${specifier}`, entry)
      list.note(resolutionRow(resolved), 'resolution')
      // an external has nothing readable behind it
      return resolved === EXTERNAL_RESOLUTION ? null : resolved
    })
  }
  /** A wait on a module's raw facts (`HostServices.awaitVirtual`). */
  const awaitFacts = <T>(canonicalId: string, read: Promise<T>): Promise<T> =>
    host.awaitVirtual && isVirtualId(canonicalId)
      ? host.awaitVirtual(canonicalId, read)
      : read
  const factsOf = (canonicalId: string) =>
    ofFile(`facts\0${canonicalId}`, () =>
      awaitFacts(canonicalId, host.rawFacts.get(canonicalId, env.name)),
    )
  const targetOf = (canonicalId: string) =>
    ofFile(`target\0${canonicalId}`, () =>
      awaitFacts(canonicalId, host.rawFacts.getTarget(canonicalId, env.name)),
    )
  // The reads of another file's parts: each returns one part and records
  // its key (README.md, "Values and summaries")
  const readableOf = async (canonicalId: string) => {
    list.note(canonicalId, 'readable')
    const readable = (await factsOf(canonicalId)).summary !== null
    list.recordPart(canonicalId, 'readable', readable)
    return readable
  }
  const parts: FileParts = {
    marker: async (canonicalId) => {
      list.note(canonicalId, 'marker')
      const marker = await ofFile(`marker\0${canonicalId}`, () =>
        awaitFacts(canonicalId, host.rawFacts.marker(canonicalId, env.name)),
      )
      list.recordPart(canonicalId, 'marker', marker)
      return marker
    },
    readable: readableOf,
    shape: async (canonicalId) => {
      list.note(canonicalId, 'shape')
      const { targetFacts } = await targetOf(canonicalId)
      list.recordPart(canonicalId, 'shape', shapeKey(targetFacts))
      return targetFacts
    },
    names: async (canonicalId) => {
      list.note(canonicalId, 'names')
      const { targetFacts } = await targetOf(canonicalId)
      list.recordPart(canonicalId, 'names', namesKey(targetFacts))
      return targetFacts.exportNames
    },
  }
  const resolver = new ExportResolver({
    // a lookup reads whether the file is readable and that entry, not the
    // file's others; its stars (the shape) only past a missing entry
    entryOf: async (canonicalId, name) => {
      list.note(canonicalId, 'readable')
      list.note(canonicalId, `entry:${name}`)
      const { summary } = await factsOf(canonicalId)
      list.recordPart(canonicalId, 'readable', summary !== null)
      list.recordEntry(canonicalId, name, summary && exportKeyOf(summary, name))
      if (summary === null) {
        return undefined
      }
      return ownEntry(summary.exports, name) ?? null
    },
    starsOf: async (canonicalId) => (await parts.shape(canonicalId)).stars,
    resolveSpecifier: (spec, importer) => resolveFrom(spec, importer),
  })
  const withdrawn = new Set<string>()
  await Promise.all(
    planners.map(async (p) => {
      if (!p.prefetch) {
        return
      }
      const ctx: PrefetchContext = {
        identity,
        host,
        resolver,
        parts,
        route: (path) => {
          const routes = host.routes
          list.record(`route\0${path}`, {
            kind: 'route-registry',
            path,
            digest: routes?.digestFor(path) ?? null,
          })
          return routes?.lookup(path) ?? null
        },
        resolve: (spec) => resolveFrom(spec, identity.canonicalId),
        resolveFrom,
        set: (data) => prefetched.set(p.name, data),
      }
      if ((await p.prefetch(t0, ctx)) === false) {
        withdrawn.add(p.name)
      }
    }),
  )
  if (withdrawn.size > 0) {
    // a withdrawn planner keeps its recorded reads: the (possibly verbatim)
    // plan is cached, so a change of what it read can bring the module back
    planners = planners.filter((p) => !withdrawn.has(p.name))
  }

  // ---- B: planning (sync) ------------------------------------------------------
  let frozen: FrozenPlan
  if (!planners.some((p) => p.plan)) {
    // the edge records' only readers are the planners' policies (phase C)
    frozen = verbatimPlan(
      t0,
      identity,
      env,
      rev,
      planners.some((p) => p.policy !== undefined),
    )
  } else {
    // Planning rounds: the core reports the regions a split would break (a
    // chunk writing a binding the route module reads) and the planners
    // re-plan with them kept in place. A kept region can free the next one
    // (a chain of writers), so the rounds continue until no new region is
    // reported. Every planner answers a fallback by keeping that root in
    // place, so each round keeps at least one more region of the module and
    // the rounds end within the region count after the first round; going
    // past it is a compiler bug (an invariant).
    let fallbacks: Array<FallbackRecord> = []
    let plan!: AnalysisPlan
    let bound = 0
    for (let round = 0; ; round++) {
      plan = planRound(
        t0,
        identity,
        env,
        prefetched,
        fallbacks,
        planners,
        input,
        displayFile,
      )
      const fresh = plan
        .fallbackRecords()
        .filter(
          (f) =>
            !fallbacks.some(
              (g) =>
                g.range.start === f.range.start && g.range.end === f.range.end,
            ),
        )
      if (round === 0) {
        bound = plan.regions.regions.length
      }
      if (fresh.length === 0) {
        break
      }
      if (round >= bound) {
        plan.diagnostic(
          invariantDiagnostic(
            tagOf(host),
            displayFile,
            invariantViolated({
              effect: 'a split part may assign a binding the module reads',
              detail: `The planning rounds of ${identity.path} did not settle within ${bound} rounds (a planner did not keep a fallback's region in place)`,
              range: fresh[0]!.range,
            }),
          ),
        )
        break
      }
      fallbacks = [...fallbacks, ...fresh]
    }
    frozen = plan.freeze(rev)
    if (langFromId(input.id) === null && plan.outputs.size > 1) {
      throw internalError(
        `A plan of ${identity.path}, whose code is no JS/TS of its own, declared a derived output (it would load the file)`,
      )
    }
    checkServerCode(
      planners,
      (p) => withConfig(plan, input.config.perPlanner[p.name]),
      frozen.plan,
      env,
      identity.canonicalId,
      tagOf(host),
      displayFile,
    )
    if (SELF_CHECKS) {
      verifyPlan(plan, frozen.plan)
    }
  }
  const { plan: emitPlan, edges } = frozen
  // ---- C: per-output edge policy (async) ----------------------------------------
  let inputMap: InputSourceMap | null | undefined
  const readInputMap = (): InputSourceMap | null => {
    if (inputMap === undefined) {
      inputMap =
        typeof input.inputMap === 'function'
          ? input.inputMap()
          : (input.inputMap ?? null)
    }
    return inputMap
  }
  for (const output of Object.keys(emitPlan.outputs) as Array<OutputId>) {
    const recipe = emitPlan.outputs[output]!
    const importerId = recipe.derivedId ?? identity.canonicalId
    for (const p of planners) {
      if (!p.policy) {
        continue
      }
      const ctx: PolicyContext = {
        identity,
        env,
        config: input.config.perPlanner[p.name],
        host,
        code: input.code,
        analysis: t0,
        inputMap: readInputMap,
        resolve: (spec, importer) => resolveFrom(spec, importer ?? importerId),
        parts,
        substitute: (edgeKey, specifier) => {
          // one record per logical edge, with every location of it
          const edge = edges[output]?.find((e) => e.edgeKey === edgeKey)
          if (edge) {
            substituteSpecifier(recipe, edge, specifier, input.code)
          }
        },
        diagnostic: (d) => emitPlan.diagnostics.push(d),
      }
      await p.policy(emitPlan, output, edges, ctx)
    }
  }
  return { kind: 'plan', plan: emitPlan }
}

/** No planner plans: the env output is the source verbatim, with its edges when a policy reads them. */
function verbatimPlan(
  t0: ModuleAnalysis,
  identity: SourceIdentity,
  env: EnvInfo,
  rev: string,
  withEdges: boolean,
): FrozenPlan {
  const code = t0.source.code
  const segments: EmitPlan['outputs'][string]['segments'] = [
    { k: 'slice', start: 0, end: code.length },
  ]
  const edgeKey = (raw: string, form: string) =>
    edgeKeyOf(env.name, identity.canonicalId, raw, form)
  const edges: PlanEdges = withEdges
    ? {
        env: dedupeEdges(
          sourceEdges(t0, edgeKey, identity.canonicalId, wholeModule()),
        ),
      }
    : {}
  return {
    plan: {
      revision: rev,
      outputs: {
        env: {
          kind: 'env',
          derivedId: null,
          mapSource: identity.path,
          segments,
          plainText: true,
        },
      },
      facts: { marker: t0.markers, planners: {} },
      dependencies: [],
      diagnostics: [],
    },
    edges,
  }
}

/** One planning round: every planner's `plan` on a fresh plan, in order, then placement. */
function planRound(
  t0: ModuleAnalysis,
  identity: SourceIdentity,
  env: EnvInfo,
  prefetched: ReadonlyMap<string, unknown>,
  fallbacks: ReadonlyArray<FallbackRecord>,
  planners: ReadonlyArray<Planner>,
  input: CompileInput,
  displayFile: string,
): AnalysisPlan {
  let serverText: ReadonlyArray<Range> | undefined
  const plan: AnalysisPlan = new AnalysisPlan(
    t0,
    identity,
    env,
    // each planner stored its own entry under its name (`PrefetchContext.set`)
    prefetched as PlannerPrefetches,
    fallbacks,
    displayFile,
    () =>
      (serverText ??= planners.flatMap(
        (p) =>
          p.serverText?.({
            ...withConfig(plan, input.config.perPlanner[p.name]),
            diagnostic: () => {},
            liveDiagnostic: () => {},
            serverText: () => {
              throw internalError(
                `The planner ${p.name} asked for the server-only text while giving its own`,
              )
            },
          }) ?? [],
      )),
  )
  for (const p of planners) {
    p.plan?.(withConfig(plan, input.config.perPlanner[p.name]))
  }
  plan.resolve()
  return plan
}

/** A planner's view of the plan with its own config. */
function withConfig(plan: AnalysisPlan, config: unknown): PlanContext {
  return {
    analysis: plan.analysis,
    t1: plan.t1,
    identity: plan.identity,
    displayPath: plan.displayPath,
    env: plan.env,
    config,
    rewrites: plan.rewrites,
    names: plan.names,
    symbols: plan.symbols,
    prefetched: plan.prefetched,
    fallbackAt: (range, kind) => plan.fallbackAt(range, kind),
    region: (range, kind) => plan.region(range, kind),
    erase: (e) => plan.erase(e),
    replace: (r) => plan.replace(r),
    append: (a) => plan.append(a),
    replaceExpression: (r) => plan.replaceExpression(r),
    declareOutput: (spec) => plan.declareOutput(spec),
    addRoot: (output, root) => plan.addRoot(output, root),
    setRouteModule: (route) => plan.setRouteModule(route),
    liveness: (output) => plan.liveness(output),
    nameOf: (sym) => plan.nameOf(sym),
    glueExportName: (sym) => plan.glueExportName(sym),
    tagGlueExports: (tag) => plan.tagGlueExports(tag),
    renameRefs: (sym, to, by, except) => plan.renameRefs(sym, to, by, except),
    setFacts: (planner, data) => plan.setFacts(planner, data),
    diagnostic: (d) => plan.diagnostic(d),
    liveDiagnostic: (d, when) => plan.liveDiagnostic(d, when),
    edgeKey: (raw, form, origin) => plan.edgeKey(raw, form, origin),
    serverText: () => plan.serverText(),
  }
}

/** The prefix of the core's own messages (`HostServices.tag`), with its space. */
function tagOf(host: HostServices): string {
  return host.tag === undefined ? '' : `${host.tag} `
}
