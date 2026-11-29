/**
 * Dev races (a save, add or removal landing while a compile, plan hit or
 * restore is in flight) end with a cold compile's outputs. Sole coverage:
 * no public input reaches these interleavings deterministically.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  expireVirtual,
  invalidate,
  restorePlans,
  revision,
} from '../src/compiler'
import {
  MemoryHost,
  dedent,
  envInfo,
  toyEnvPlanner,
  toySummaryPlanner,
} from './helpers'
import {
  RECOGNIZER,
  exportsReader,
  gate,
  heldReader,
  holdResolutions,
  overtakenReader,
  throwingOnce,
  turn,
} from './race-helpers'
import type { CompileOutput, Planner } from '../src/compiler'

const planners = (): Array<Planner> => [toySummaryPlanner(), toyEnvPlanner()]
const CLIENT = envInfo({ name: 'client', type: 'client' })

const memoryHost = (files: Record<string, string>) =>
  new MemoryHost({ files, recognizer: RECOGNIZER })

const factsOf = (out: CompileOutput | null) => out?.facts.planners
const messagesOf = (out: CompileOutput | null) =>
  out!.diagnostics.map((d) => d.message)

describe('repeating an invalidation', () => {
  // page.ts -> user.ts -> db.ts; a checkout writes both, reported apart
  const files = {
    '/app/db.ts': 'export const make = 1\n',
    '/app/user.ts': dedent(`
      import { make as inner } from './db'
      export const make = inner
    `),
    '/app/page.ts': dedent(`
      import { make } from './user'
      export const page = make
    `),
  }
  const summaryOf = (out: CompileOutput | null) =>
    out!.facts.planners['toy-summary']

  it('a dependent saved while its dependency is invalidated still re-plans its importers', async () => {
    const host = memoryHost(files)
    await host.compile('/app/user.ts', planners())
    await host.compile('/app/page.ts', planners())
    host.write(
      '/app/db.ts',
      dedent(`
        import { createServerOnlyFn } from 'toy-start'
        export const make = createServerOnlyFn(() => 1)
      `),
    )
    host.write(
      '/app/user.ts',
      dedent(`
        import { createClientOnlyFn } from 'toy-start'
        export const make = createClientOnlyFn(() => 2)
      `),
    )
    await invalidate(host.caches, { path: '/app/db.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual(['/app/user.ts'])
    await host.compile('/app/user.ts', planners())
    await invalidate(
      host.caches,
      { path: '/app/user.ts', kind: 'change' },
      host,
    )
    expect(host.caches.stale.take(CLIENT.name)).toEqual(['/app/page.ts'])
    const page = await host.compile('/app/page.ts', planners())
    expect(summaryOf(page)).toEqual(
      summaryOf(
        await memoryHost(host.files).compile('/app/page.ts', planners()),
      ),
    )
  })

  // `a.ts` appears (reported as a change) while `x.ts`'s compile is held
  it('a compile in flight that met a failed import is restarted when the import resolves now', async () => {
    let hold = false
    const reading = gate()
    const release = gate()
    const importer = dedent(`
      import { make } from './a'
      import { other } from './k'
      export const use = make
    `)
    const host = new MemoryHost({
      files: {
        '/app/k.ts': 'export const other = 1\n',
        '/app/x.ts': importer,
      },
      recognizer: RECOGNIZER,
      onRead: (path) => {
        if (hold && path === '/app/k.ts') {
          reading.open()
          return release.opened
        }
        return undefined
      },
    })
    hold = true
    const compiling = host.compile('/app/x.ts', planners())
    await reading.opened
    host.write('/app/a.ts', SERVER_ONLY)
    host.write('/app/y.ts', importer.replace("'./k'", "'./a'"))
    await host.compile('/app/y.ts', planners())
    await invalidate(host.caches, { path: '/app/a.ts', kind: 'change' }, host)
    hold = false
    release.open()
    const cold = factsOf(
      await memoryHost(host.files).compile('/app/x.ts', planners()),
    )
    expect(factsOf(await compiling)).toEqual(cold)
    expect(factsOf(await host.compile('/app/x.ts', planners()))).toEqual(cold)
  })
})

const SERVER_ONLY = dedent(`
  import { createServerOnlyFn } from 'toy-start'
  export const make = createServerOnlyFn(() => 1)
`)
const SERVER_ONLY_MAKE = { t: 'envOnlyResult', kind: 'server' }

const virtualReader = (): Planner => ({
  name: 'toy',
  tier: 1,
  gate: () => true,
  async prefetch(_t0, ctx) {
    const found = await ctx.resolver.resolve('virtual:foo', 'make')
    ctx.set(found.k === 'found' ? found.value : found.k)
  },
  plan(ctx) {
    ctx.setFacts('toy', ctx.prefetched.get('toy') ?? null)
  },
})

describe('events that move the file set', () => {
  const IMPORTER = "import { make } from './a'\nexport const use = make\n"

  // `a.ts` removed and re-created while `x.ts`'s compile finds `a/index.ts`
  it.for([
    [false, true],
    [false, false],
    [true, true],
    [true, false],
  ] as const)(
    'a compile in flight that found the twin of a file removed and created again within one change: published plan %s, same text %s',
    async ([published, sameText]) => {
      let hold = false
      const reading = gate()
      const release = gate()
      const host = new MemoryHost({
        files: {
          '/app/a.ts': SERVER_ONLY,
          '/app/a/index.ts': 'export const make = 1\n',
          '/app/k.ts': 'export const other = 1\n',
          '/app/h.ts': 'export const h = 1\n',
          '/app/w.ts': IMPORTER,
          '/app/x.ts':
            "import { other } from './k'\nexport const use = other\n",
        },
        recognizer: RECOGNIZER,
        onRead: (path) => {
          if (hold && path === '/app/h.ts') {
            reading.open()
            return release.opened
          }
          return undefined
        },
      })
      await host.compile('/app/w.ts', planners())
      if (published) {
        await host.compile('/app/x.ts', planners())
      }
      host.write(
        '/app/x.ts',
        dedent(`
          import { make } from './a'
          import { other } from './k'
          import { h } from './h'
          export const use = make
        `),
      )
      await invalidate(host.caches, { path: '/app/x.ts', kind: 'change' }, host)
      delete host.files['/app/a.ts']
      hold = true
      const compiling = host.compile('/app/x.ts', planners())
      await reading.opened
      host.write(
        '/app/a.ts',
        sameText ? SERVER_ONLY : SERVER_ONLY.replace('() => 1', '() => 2'),
      )
      await invalidate(host.caches, { path: '/app/a.ts', kind: 'change' }, host)
      hold = false
      release.open()
      const cold = factsOf(
        await memoryHost(host.files).compile('/app/x.ts', planners()),
      )
      expect(factsOf(await compiling)).toEqual(cold)
      host.caches.stale.take(CLIENT.name)
      expect(factsOf(await host.compile('/app/x.ts', planners()))).toEqual(cold)
    },
  )
})

describe('a request of an older text', () => {
  const OLD = "import { make as inner } from './l'\nexport const make = inner\n"
  const NEW = "import { make as inner } from './m'\nexport const make = inner\n"

  it("an older text's request answered after the newer text's compile leaves the newer plan's dependencies", async () => {
    let holding = false
    let release!: () => void
    let held!: () => void
    const asked = new Promise<void>((r) => (held = r))
    const host = new MemoryHost({
      files: {
        '/app/l.ts': 'export const make = 1\n',
        '/app/m.ts': 'export const make = 2\n',
        '/app/a.ts': OLD,
      },
      recognizer: RECOGNIZER,
      onResolve: (specifier) => {
        if (holding && specifier === './l') {
          holding = false
          held()
          return new Promise<void>((r) => (release = r))
        }
        return undefined
      },
    })
    await host.compile('/app/a.ts', planners())
    await invalidate(host.caches, { path: '/app/l.ts', kind: 'change' }, host)
    holding = true
    const older = host.compile('/app/a.ts', planners())
    await asked
    host.write('/app/a.ts', NEW)
    await invalidate(host.caches, { path: '/app/a.ts', kind: 'change' }, host)
    const newer = await host.compile('/app/a.ts', planners())
    release()
    expect(factsOf(await older)).toEqual(
      factsOf(
        await memoryHost({ ...host.files, '/app/a.ts': OLD }).compile(
          '/app/a.ts',
          planners(),
        ),
      ),
    )
    expect(factsOf(newer)).toEqual(
      factsOf(await memoryHost(host.files).compile('/app/a.ts', planners())),
    )
    host.write('/app/m.ts', SERVER_ONLY)
    await invalidate(host.caches, { path: '/app/m.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual(['/app/a.ts'])
    expect(factsOf(await host.compile('/app/a.ts', planners()))).toEqual(
      factsOf(await memoryHost(host.files).compile('/app/a.ts', planners())),
    )
  })
})

describe('a check that waits while an event lands', () => {
  const PAGE = '/app/page.ts'
  const files = {
    [PAGE]: "import { make } from './w'\nexport const use = make\n",
    '/app/a.ts': SERVER_ONLY,
    '/app/b.ts': 'export const make = 1\n',
  }

  function aliasHost() {
    const host = new MemoryHost({
      files,
      recognizer: RECOGNIZER,
      resolve: (specifier) => (specifier === './w' ? '/app/b.ts' : null),
    })
    return { host, arm: () => holdResolutions(host)('./w') }
  }

  const cold = async () =>
    factsOf(await aliasHost().host.compile(PAGE, planners()))

  // the compiled text (a plugin's banner) differs from the file's bytes
  it("after the event of a file's own save, a change of what it reads still rebuilds it", async () => {
    const { host, arm } = aliasHost()
    const banner = `/* a plugin's banner */\n${files[PAGE]}`
    const { reached, release } = arm()
    const compiling = host.compile(PAGE, planners(), { code: banner })
    await reached
    await invalidate(host.caches, { path: PAGE, kind: 'change' }, host)
    release()
    expect(factsOf(await compiling)).toEqual(await cold())
    if (host.caches.stale.take(CLIENT.name).includes(PAGE)) {
      await host.compile(PAGE, planners(), { code: banner })
    }
    host.write('/app/b.ts', SERVER_ONLY)
    await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
  })

  // a watch build publishes a new digest with no file event
  it('a plan hit whose route-registry digest changed during its check answers the new digest', async () => {
    let digest = 'first'
    const routePlanner = (): Planner => ({
      name: 'toy-route',
      tier: 1,
      gate: () => true,
      async prefetch(_t0, ctx) {
        ctx.ledger.record({ kind: 'route-registry', path: PAGE, digest })
        const value = digest
        await ctx.resolve('./w')
        ctx.set(value)
      },
      plan(ctx) {
        ctx.setFacts('toy-route', ctx.prefetched.get('toy-route') ?? null)
      },
    })
    const withRoutes = (host: MemoryHost) =>
      Object.assign(host, {
        routes: { lookup: () => null, digestFor: () => digest },
      })
    const { host, arm } = aliasHost()
    withRoutes(host)
    await host.compile(PAGE, [routePlanner()])
    host.write('/app/c.ts', 'export const c = 1\n')
    await invalidate(host.caches, { path: '/app/c.ts', kind: 'add' }, host)
    const { reached, release } = arm()
    const hit = host.compile(PAGE, [routePlanner()])
    await reached
    digest = 'second'
    release()
    const fresh = withRoutes(aliasHost().host)
    expect(factsOf(await hit)).toEqual(
      factsOf(await fresh.compile(PAGE, [routePlanner()])),
    )
  })
})

// `b.ts` saved while `a.ts`'s attempt checks: event read, check and resolver interleave
describe('a dependency saved while a compile checks its snapshot', () => {
  async function duringSave(saved: string) {
    const files = {
      '/app/a.ts': "import { make } from './b'\nexport const x = make\n",
      '/app/b.ts': 'export const make = 1\n',
    }
    let holdEventRead = false
    let holdCheck = false
    let holdPrefetch = true
    let attempts = 0
    const eventRead = gate()
    const eventReading = gate()
    const checkResolve = gate()
    const checkResolving = gate()
    const read = gate()
    const proceed = gate()
    const host = new MemoryHost({
      files,
      recognizer: RECOGNIZER,
      onRead: async (path) => {
        if (path === '/app/b.ts' && holdEventRead) {
          holdEventRead = false
          eventReading.open()
          await eventRead.opened
        }
      },
      onResolve: async () => {
        if (holdCheck) {
          holdCheck = false
          checkResolving.open()
          await checkResolve.opened
        }
      },
    })
    const planner = (): Planner => ({
      name: 'toy',
      tier: 1,
      gate: () => true,
      async prefetch(_t0, ctx) {
        attempts++
        const target = await ctx.resolve('./b')
        const found = await ctx.resolver.resolve(target!, 'make')
        if (holdPrefetch) {
          holdPrefetch = false
          read.open()
          await proceed.opened
        }
        ctx.set(found.k === 'found' ? found.value : found.k)
      },
      plan(ctx) {
        ctx.setFacts('toy', ctx.prefetched.get('toy') ?? null)
      },
    })
    const compiling = host.compile('/app/a.ts', [planner()])
    await read.opened
    host.write('/app/b.ts', saved)
    holdEventRead = true
    const event = invalidate(
      host.caches,
      { path: '/app/b.ts', kind: 'change' },
      host,
    )
    await Promise.race([eventReading.opened, event])
    holdCheck = true
    proceed.open()
    await Promise.race([checkResolving.opened, compiling])
    holdCheck = false
    eventRead.open()
    await event
    checkResolve.open()
    const out = await compiling
    const tried = attempts
    const cold = await memoryHost(host.files).compile('/app/a.ts', [planner()])
    return { out, cold, attempts: tried }
  }

  it.for([
    ['a change of the export', 'export function make() {}\n'],
    ['a comment-only edit', '// a note\nexport const make = 1\n'],
  ] as const)(
    '%s: the compile answers the saved dependency',
    async ([, saved]) => {
      const { out, cold } = await duringSave(saved)
      expect(out!.facts.planners).toEqual(cold!.facts.planners)
    },
  )

  it('a comment-only edit: the compile is not attempted again', async () => {
    const { attempts } = await duringSave('// a note\nexport const make = 1\n')
    expect(attempts).toBe(1)
  })
})

describe('a compile whose attempts were all overtaken, and the rebuild of its text', () => {
  it('the rebuild answers the dependency as it is and publishes', async () => {
    const files = {
      '/app/a.ts': "import { make } from './b'\nexport const x = make\n",
      '/app/b.ts': 'export const make = 1\n',
    }
    const host = memoryHost(files)
    const { planner, nextHeld } = overtakenReader(3)
    const first = host.compile('/app/a.ts', [planner()])
    for (let save = 1; save <= 3; save++) {
      const release = await nextHeld()
      host.write(
        '/app/b.ts',
        save % 2 === 1
          ? 'export function make() {}\n'
          : 'export const make = 1\n',
      )
      await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
      release()
    }
    await first
    expect(host.caches.stale.take(CLIENT.name)).toEqual(['/app/a.ts'])
    const rebuilt = await host.compile('/app/a.ts', [planner()])
    expect(rebuilt!.facts.planners).toEqual(
      (await memoryHost(host.files).compile('/app/a.ts', [planner()]))!.facts
        .planners,
    )
    host.write('/app/b.ts', 'export const make = 2\n')
    await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual(['/app/a.ts'])
  })
})

// `TSR_COMPILER_NO_CACHE` changes reuse, never what an event stales (a
// dependency that stops parsing keeps its importers' decisions)
describe('a cache knob and what a dependency save reaches', () => {
  const reader = (): Planner => ({
    name: 'reads-target',
    tier: 0,
    gate: (t0) => t0.hasImportOrExport,
    plan() {},
    async policy(_plan, output, edges, ctx) {
      for (const e of edges[output] ?? []) {
        const target = await ctx.resolve(e.specifier)
        if (target !== null) {
          await ctx.targetFacts(target)
        }
      }
    },
  })
  it.for(
    ['', 'plans', 'facts', 'targets', 'all'].flatMap((knob) =>
      (
        [
          ['broken', 'export const make = \n', []],
          ['with other exports', 'export const other = 1\n', ['/app/a.ts']],
          ['with a comment only', '// note\nexport const make = 1\n', []],
        ] as const
      ).map(([name, saved, stale]) => [knob, name, saved, stale] as const),
    ),
  )('knob "%s": the dependency saved %s', async ([knob, , saved, stale]) => {
    vi.stubEnv('TSR_COMPILER_NO_CACHE', knob)
    try {
      const host = new MemoryHost({
        files: {
          '/app/a.ts': "import { make } from './b'\nexport const x = make\n",
          '/app/b.ts': 'export const make = 1\n',
        },
      })
      await host.compile('/app/a.ts', [reader()])
      host.write('/app/b.ts', saved)
      await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
      expect(host.caches.stale.take(CLIENT.name)).toEqual(stale)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('a restored plan, and an untouched compile of its module', () => {
  async function restored() {
    const files = {
      '/app/a.ts': "import { make } from './b'\nexport const x = make\n",
      '/app/b.ts': 'export const make = 1\n',
    }
    const first = memoryHost(files)
    const persisted = (await first.compile('/app/a.ts', [toySummaryPlanner()]))!
      .persisted!
    const host = memoryHost(files)
    expect(await restorePlans(host.caches, [persisted], host)).toEqual([])
    return host
  }

  // the untouched compile is now the latest answer: nothing read `b.ts`
  it('a change of what the restored plan read stales nothing', async () => {
    const host = await restored()
    expect(
      await host.compile('/app/a.ts', [toySummaryPlanner()], {
        code: 'export const x = 1\n',
      }),
    ).toBeNull()
    host.write('/app/b.ts', 'export function make() {}\n')
    await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual([])
  })

  it('without a compile, a change of what the restored plan read stales its module', async () => {
    const host = await restored()
    host.write('/app/b.ts', 'export function make() {}\n')
    await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual(['/app/a.ts'])
  })
})

describe('an older text whose plan hit fails while the newer text publishes', () => {
  it.for(['together', 'newer first'] as const)(
    'the newer plan stays published and its answer current (%s)',
    async (order) => {
      const PAGE = '/app/page.ts'
      const OLD = "import { make } from './w'\nexport const use = make\n"
      const NEW =
        "import { make } from './v'\nexport const use = make\nexport const more = 1\n"
      const target = { w: '/app/a.ts' }
      const host = new MemoryHost({
        files: {
          [PAGE]: OLD,
          '/app/a.ts': SERVER_ONLY,
          '/app/b.ts': 'export const make = 1\n',
          '/app/tsconfig.json': '{}\n',
        },
        recognizer: RECOGNIZER,
        resolve: (specifier) =>
          specifier === './w'
            ? target.w
            : specifier === './v'
              ? '/app/b.ts'
              : null,
      })
      const arm = holdResolutions(host)
      let holdPrefetch = false
      const inPrefetch = gate()
      const leavePrefetch = gate()
      const holder = (): Planner => ({
        name: 'holder',
        tier: 1,
        gate: () => true,
        async prefetch(_t0, ctx) {
          await ctx.resolve('./v')
          if (holdPrefetch) {
            holdPrefetch = false
            inPrefetch.open()
            await leavePrefetch.opened
          }
        },
        plan() {},
      })
      const all = () => [toySummaryPlanner(), toyEnvPlanner(), holder()]
      await host.compile(PAGE, all())
      target.w = '/app/b.ts'
      host.write('/app/tsconfig.json', '{ "x": 1 }\n')
      await invalidate(
        host.caches,
        { path: '/app/tsconfig.json', kind: 'change' },
        host,
      )
      const w = arm('./w')
      const older = host.settle(PAGE, all(), () => undefined, { code: OLD })
      await w.reached
      host.write(PAGE, NEW)
      holdPrefetch = true
      let newerCurrent: boolean | undefined
      const published = gate()
      const newer = host.settle(PAGE, all(), async (s) => {
        published.open()
        await older
        newerCurrent = s.current()
      })
      await inPrefetch.opened
      host.write('/app/c.ts', 'export const c = 1\n')
      await invalidate(host.caches, { path: '/app/c.ts', kind: 'add' }, host)
      const v = arm('./v')
      leavePrefetch.open()
      await v.reached
      if (order === 'together') {
        w.release()
        v.release()
      } else {
        v.release()
        await published.opened
        w.release()
      }
      await Promise.all([older, newer])
      expect(newerCurrent).toBe(true)
      const cache = host.caches.plans.get(CLIENT.name)!
      expect(cache.keys().map((k) => cache.get(k)?.revision)).toEqual([
        revision(NEW),
      ])
    },
  )
})

describe("an own-file event of the latest request's text", () => {
  const OLD = "import { make } from './b'\nexport const x = make\n"
  const NEW = "import { make } from './b'\nexport const y = make\n"
  const files = { '/app/a.ts': OLD, '/app/b.ts': 'export const make = 1\n' }

  it('an open untouched settlement of that text stays current', async () => {
    const host = memoryHost(files)
    const UNTOUCHED = 'export const x = 1\n'
    host.write('/app/a.ts', UNTOUCHED)
    let current: boolean | undefined
    await host.settle('/app/a.ts', [toySummaryPlanner()], async (s) => {
      expect(s.kind).toBe('untouched')
      await invalidate(host.caches, { path: '/app/a.ts', kind: 'change' }, host)
      current = s.current()
    })
    expect(current).toBe(true)
  })

  it.for([
    ['no plan of the file yet', false],
    ['a plan of the old text', true],
  ] as const)(
    'a compile of that text in flight takes one attempt (%s)',
    async ([, prior]) => {
      const host = memoryHost(files)
      const reader = heldReader()
      if (prior) {
        await host.compile('/app/a.ts', [reader.planner()])
      }
      host.write('/app/a.ts', NEW)
      const before = reader.attempts()
      const { reached, proceed } = reader.hold()
      let current: boolean | undefined
      const compiling = host.settle('/app/a.ts', [reader.planner()], (s) => {
        current = s.current()
      })
      await reached
      await invalidate(host.caches, { path: '/app/a.ts', kind: 'change' }, host)
      proceed()
      await compiling
      expect(reader.attempts() - before).toBe(1)
      expect(current).toBe(true)
    },
  )
})

describe("an own-file event of another text than the latest request's", () => {
  const DEP = 'export const make = 1\n'

  it('a module compiled in place: its compile publishes, and a change of what it reads rebuilds it', async () => {
    const PAGE = '/app/page.vue'
    const host = memoryHost({
      [PAGE]: "import { make } from './b'\nexport const x = make\n",
      '/app/b.ts': DEP,
    })
    const reader = heldReader()
    const extra = { lang: 'ts', inPlace: true } as const
    const { reached, proceed } = reader.hold()
    const compiling = host.compile(PAGE, [reader.planner()], extra)
    await reached
    await invalidate(host.caches, { path: PAGE, kind: 'change' }, host)
    proceed()
    await compiling
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
    host.write('/app/b.ts', 'export function make() {}\n')
    await invalidate(host.caches, { path: '/app/b.ts', kind: 'change' }, host)
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
  })

  it('an open untouched answer is not current after the event', async () => {
    const PAGE = '/app/page.ts'
    const host = memoryHost({
      [PAGE]: 'export const x = 1\n',
      '/app/b.ts': DEP,
    })
    let current: boolean | undefined
    await host.settle(PAGE, [toySummaryPlanner()], async (s) => {
      expect(s.kind).toBe('untouched')
      host.write(PAGE, 'export const y = 2\n')
      await invalidate(host.caches, { path: PAGE, kind: 'change' }, host)
      current = s.current()
    })
    expect(current).toBe(false)
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
  })

  it('a compile of the old text in flight, and the event of a new text no request asked for: the file is built again', async () => {
    const PAGE = '/app/page.ts'
    const host = memoryHost({
      [PAGE]: "import { make } from './b'\nexport const x = make\n",
      '/app/b.ts': DEP,
    })
    const reader = heldReader()
    const { reached, proceed } = reader.hold()
    const compiling = host.compile(PAGE, [reader.planner()])
    await reached
    host.write(PAGE, "import { make } from './b'\nexport const y = make\n")
    await invalidate(host.caches, { path: PAGE, kind: 'change' }, host)
    proceed()
    await compiling
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
  })
})

describe('two reads of one dependency during a save and its revert', () => {
  it('the compile answers what a cold compile does', async () => {
    const OLDER = 'export const older = 1\n'
    const files = {
      '/app/page.ts': "import { older } from './dep'\nexport const x = older\n",
      '/app/dep.ts': OLDER,
    }
    const first = gate()
    const next = gate()
    const second = gate()
    const finish = gate()
    let hold = true
    const reads = (): Planner => ({
      name: 'reads',
      tier: 0,
      gate: () => true,
      plan() {},
      async policy(_plan, _output, _edges, ctx) {
        const a = (await ctx.targetFacts('/app/dep.ts')).exportNames
        const held = hold
        if (held) {
          first.open()
          await next.opened
        }
        const b = (await ctx.targetFacts('/app/dep.ts')).exportNames
        if (held) {
          hold = false
          second.open()
          await finish.opened
        }
        if (a.join() !== b.join()) {
          ctx.diagnostic({
            severity: 'warning',
            by: 'reads',
            code: 'mismatch',
            message: `${a.join()} then ${b.join()}`,
          })
        }
      },
    })
    const host = memoryHost(files)
    const pending = host.compile('/app/page.ts', [reads()])
    await first.opened
    host.write('/app/dep.ts', 'export const newer = 2\n')
    await invalidate(host.caches, { path: '/app/dep.ts', kind: 'change' }, host)
    next.open()
    await second.opened
    host.write('/app/dep.ts', OLDER)
    await invalidate(host.caches, { path: '/app/dep.ts', kind: 'change' }, host)
    finish.open()
    const out = await pending
    const again = await host.compile('/app/page.ts', [reads()])
    const cold = await memoryHost(files).compile('/app/page.ts', [reads()])
    expect(out!.diagnostics).toEqual(cold!.diagnostics)
    expect(again!.diagnostics).toEqual(cold!.diagnostics)
  })
})

describe('a virtual module that read as missing and then loads', () => {
  it('a watch rebuild compiles its importer against the loaded module', async () => {
    const files = {
      '/app/a.ts':
        "import { make } from 'virtual:foo'\nexport const x = make\n",
    }
    const virtual: Record<string, string> = {}
    const host = new MemoryHost({ files, recognizer: RECOGNIZER, virtual })
    expect(
      (await host.compile('/app/a.ts', [virtualReader()]))!.facts.planners,
    ).toEqual({ toy: 'absent' })
    virtual['virtual:foo'] = SERVER_ONLY
    expireVirtual(host.caches, CLIENT.name)
    const out = await host.compile('/app/a.ts', [virtualReader()])
    expect(out!.facts.planners).toEqual({ toy: SERVER_ONLY_MAKE })
  })
})

describe('a resolution that moves during a check', () => {
  const PAGE = '/app/page.ts'
  const ALT = '/app/alt/w.ts'
  function setup() {
    const host = new MemoryHost({
      files: {
        [PAGE]: "import { make } from './w'\nexport const use = make\n",
        '/app/a.ts': SERVER_ONLY,
      },
      recognizer: RECOGNIZER,
      resolve: (specifier, _importer, files) =>
        specifier === './w' ? (ALT in files ? ALT : '/app/a.ts') : null,
    })
    const hold = holdResolutions(host)
    const arm = () => hold('./w')
    const retarget = async () => {
      host.write(ALT, 'export const make = 1\n')
      await invalidate(host.caches, { path: ALT, kind: 'add' }, host)
    }
    const moveFileSet = async () => {
      host.write('/app/c.ts', 'export const c = 1\n')
      await invalidate(host.caches, { path: '/app/c.ts', kind: 'add' }, host)
    }
    return { host, arm, retarget, moveFileSet }
  }
  const cold = async () => {
    const { host, retarget } = setup()
    await retarget()
    return factsOf(await host.compile(PAGE, planners()))
  }

  it("an open answer of the plan is not current, and the file's other outputs are built again", async () => {
    const { host, arm, retarget, moveFileSet } = setup()
    await host.compile(PAGE, planners())
    host.caches.stale.take(CLIENT.name)
    const entered = gate()
    const hold = gate()
    let after: boolean | undefined
    const open = host.settle(PAGE, planners(), async (s) => {
      entered.open()
      await hold.opened
      after = s.current()
    })
    await entered.opened
    await moveFileSet()
    const { reached, release } = arm()
    const hit = host.compile(PAGE, planners())
    await reached
    await retarget()
    release()
    expect(factsOf(await hit)).toEqual(await cold())
    hold.open()
    await open
    expect(after).toBe(false)
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
  })

  it('a compile whose resolution moves during its check answers the new target', async () => {
    const { host, arm, retarget } = setup()
    const { reached, release } = arm()
    const compiling = host.compile(PAGE, planners())
    await reached
    await retarget()
    release()
    expect(factsOf(await compiling)).toEqual(await cold())
    expect(factsOf(await host.compile(PAGE, planners()))).toEqual(await cold())
  })

  it('a restored plan whose resolution moves during its check is reported stale', async () => {
    const persisted = (await setup().host.compile(PAGE, planners()))!.persisted!
    const { host, arm, retarget } = setup()
    const { reached, release } = arm()
    const restoring = restorePlans(host.caches, [persisted], host)
    await reached
    await retarget()
    release()
    expect(await restoring).toEqual([persisted.key])
  })

  it('a request of the same text arriving during its compile joins it: one attempt', async () => {
    const { host, arm, retarget, moveFileSet } = setup()
    const reader = heldReader('./w')
    await host.compile(PAGE, [reader.planner()])
    await moveFileSet()
    const { reached, release } = arm()
    const second = host.compile(PAGE, [reader.planner()])
    await reached
    await retarget()
    const held = reader.hold()
    const before = reader.attempts()
    release()
    await held.reached
    const third = host.compile(PAGE, [reader.planner()])
    await turn()
    held.proceed()
    const [a, b] = await Promise.all([second, third])
    expect(reader.attempts() - before).toBe(1)
    expect(factsOf(a)).toEqual(factsOf(b))
  })
})

describe("a virtual module's marker read as missing, and the module loading", () => {
  const MARKER = 'my-server-only'
  const files = {
    '/app/page.ts': "import 'virtual:generated'\nexport const x = 1\n",
  }
  const markerSpecifiers = { [MARKER]: 'server-only' } as const
  const LOADED = `import '${MARKER}'\nexport const x = 1\n`
  const markerReader = (held?: () => Promise<void>): Planner => ({
    name: 'marker',
    tier: 0,
    gate: () => true,
    plan() {},
    async policy(_plan, _output, _edges, ctx) {
      const marker = await ctx.targetMarker('virtual:generated')
      await held?.()
      if (marker) {
        ctx.diagnostic({
          severity: 'warning',
          by: 'marker',
          code: 'guard',
          message: marker,
        })
      }
    },
  })
  const LOADED_MARKER = ['server-only']

  const virtualModules = (threw: boolean) => {
    if (threw) {
      return throwingOnce()
    }
    const virtual: Record<string, string> = {}
    return { loaded: virtual, virtual }
  }
  const markerHost = (
    virtual: Record<string, string>,
    more: Record<string, string> = {},
  ) =>
    new MemoryHost({
      files: { ...files, ...more },
      recognizer: RECOGNIZER,
      virtual,
      markerSpecifiers,
    })

  it.for([
    [
      'a watch rebuild (`expireVirtual`) compiles the importer against the loaded module',
      false,
    ],
    [
      'a watch rebuild after a load that threw and then recovers sees the marker',
      true,
    ],
  ] as const)('%s', async ([, threw]) => {
    const { loaded, virtual } = virtualModules(threw)
    const host = markerHost(virtual)
    expect(
      messagesOf(await host.compile('/app/page.ts', [markerReader()])),
    ).toEqual([])
    loaded['virtual:generated'] = LOADED
    expireVirtual(host.caches, CLIENT.name)
    expect(
      messagesOf(await host.compile('/app/page.ts', [markerReader()])),
    ).toEqual(LOADED_MARKER)
  })

  it('a load that threw is read again: the next request after a save sees the marker', async () => {
    const { loaded, virtual } = throwingOnce()
    const host = markerHost(virtual, {
      '/app/other.ts': 'export const o = 1\n',
    })
    expect(
      messagesOf(await host.compile('/app/page.ts', [markerReader()])),
    ).toEqual([])
    loaded['virtual:generated'] = LOADED
    host.write('/app/other.ts', 'export const o = 2\n')
    await invalidate(
      host.caches,
      { path: '/app/other.ts', kind: 'change' },
      host,
    )
    expect(
      messagesOf(await host.compile('/app/page.ts', [markerReader()])),
    ).toEqual(LOADED_MARKER)
  })

  it.for([
    [
      "a load that threw, announced during the importer's compile, reaches the importer",
      true,
    ],
    [
      "its change event during the importer's compile reaches the importer",
      false,
    ],
  ] as const)('%s', async ([, threw]) => {
    const { loaded, virtual } = virtualModules(threw)
    const host = markerHost(virtual)
    const reached = gate()
    const proceed = gate()
    let once = true
    const compiling = host.compile('/app/page.ts', [
      markerReader(async () => {
        if (once) {
          once = false
          reached.open()
          await proceed.opened
        }
      }),
    ])
    await reached.opened
    loaded['virtual:generated'] = LOADED
    await invalidate(
      host.caches,
      { path: 'virtual:generated', kind: 'change' },
      host,
    )
    proceed.open()
    expect(messagesOf(await compiling)).toEqual(LOADED_MARKER)
    expect(
      messagesOf(await host.compile('/app/page.ts', [markerReader()])),
    ).toEqual(LOADED_MARKER)
  })
})

describe("a virtual module's exports read when its load threw", () => {
  it('the next request after a save reads the loaded module', async () => {
    const files = {
      '/app/a.ts':
        "import { make } from 'virtual:foo'\nexport const x = make\n",
      '/app/other.ts': 'export const o = 1\n',
    }
    const { loaded, virtual } = throwingOnce()
    const host = new MemoryHost({ files, recognizer: RECOGNIZER, virtual })
    expect(
      (await host.compile('/app/a.ts', [virtualReader()]))!.facts.planners,
    ).toEqual({ toy: 'absent' })
    loaded['virtual:foo'] = SERVER_ONLY
    host.write('/app/other.ts', 'export const o = 2\n')
    await invalidate(
      host.caches,
      { path: '/app/other.ts', kind: 'change' },
      host,
    )
    const out = await host.compile('/app/a.ts', [virtualReader()])
    expect(out!.facts.planners).toEqual({ toy: SERVER_ONLY_MAKE })
  })
})

describe('a file removed and created again with the same bytes during its compile', () => {
  it('the answer is not current; the rebuild of the file is', async () => {
    const PAGE = '/app/page.ts'
    const TEXT = "import { make } from './b'\nexport const x = make\n"
    const host = memoryHost({
      [PAGE]: TEXT,
      '/app/b.ts': 'export const make = 1\n',
    })
    const reader = heldReader()
    const { reached, proceed } = reader.hold()
    let current: boolean | undefined
    const compiling = host.settle(PAGE, [reader.planner()], (s) => {
      current = s.current()
    })
    await reached
    delete host.files[PAGE]
    await invalidate(host.caches, { path: PAGE, kind: 'unlink' }, host)
    host.write(PAGE, TEXT)
    await invalidate(host.caches, { path: PAGE, kind: 'add' }, host)
    proceed()
    await compiling
    expect(current).toBe(false)
    expect(host.caches.stale.take(CLIENT.name)).toEqual([PAGE])
    let rebuilt: boolean | undefined
    await host.settle(PAGE, [reader.planner()], (s) => {
      rebuilt = s.current()
    })
    expect(rebuilt).toBe(true)
  })
})

describe('one specifier from two importers in one attempt', () => {
  it('each importer gets its own resolution', async () => {
    const files = {
      '/app/page.ts':
        "import { make } from './x'\nimport { make as m } from './lib'\nexport const use = [make, m]\n",
      '/app/x.ts': 'export const make = 1\n',
      '/app/lib/index.ts': "export * from './x'\n",
      '/app/lib/x.ts': SERVER_ONLY,
    }
    const out = await memoryHost(files).compile('/app/page.ts', [
      toySummaryPlanner(),
    ])
    const facts = out!.facts.planners['toy-summary'] as Record<string, unknown>
    expect(facts['./lib']).toEqual(SERVER_ONLY_MAKE)
    expect(facts['./x']).not.toEqual(facts['./lib'])
  })
})

/** Fakes `setTimeout`: the in-place-save retries and the editor's write take no time. */
function onFakeClock() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

async function settled<T>(pending: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync()
  return pending
}

/** An editor's in-place save: truncate, then write 12 ms later. */
function saveInPlace(host: MemoryHost, path: string, text: string) {
  host.write(path, '')
  setTimeout(() => host.write(path, text), 12)
}

// chokidar's 50 ms throttle reports only the truncation, not the write
describe('a dependency truncated and written while a compile that resolved it runs', () => {
  onFakeClock()
  const DEP = '/app/dep.ts'
  const importer = "import * as dep from './dep'\nexport const out = dep\n"
  function save(host: MemoryHost) {
    saveInPlace(host, DEP, 'export const newValue = 2\n')
    return invalidate(host.caches, { path: DEP, kind: 'change' }, host)
  }

  it('the compile reads the saved text, not the empty one', async () => {
    const files = {
      '/app/page.ts': importer,
      [DEP]: 'export const oldValue = 1\n',
    }
    const reader = exportsReader(true)
    const host = memoryHost(files)
    const compiling = host.compile('/app/page.ts', [reader.planner()])
    await reader.reached
    await save(host)
    reader.proceed()
    const returned = messagesOf(await settled(compiling))
    expect(returned).toEqual(['newValue'])
    expect(
      messagesOf(
        await settled(
          host.compile('/app/page.ts', [exportsReader().planner()]),
        ),
      ),
    ).toEqual(['newValue'])
  })

  it('a compile of an older text reading it does not leave the empty text to another importer', async () => {
    const files = {
      '/app/page.ts': importer,
      '/app/other.ts': importer,
      [DEP]: 'export const oldValue = 1\n',
    }
    const reader = exportsReader(true)
    const host = memoryHost(files)
    const compiling = host.compile('/app/page.ts', [reader.planner()])
    await reader.reached
    host.write('/app/page.ts', 'export const out = 0\n')
    await invalidate(
      host.caches,
      { path: '/app/page.ts', kind: 'change' },
      host,
    )
    expect(
      await host.compile('/app/page.ts', [exportsReader().planner()]),
    ).toBeNull()
    await save(host)
    reader.proceed()
    await settled(compiling)
    expect(
      messagesOf(
        await settled(
          host.compile('/app/other.ts', [exportsReader().planner()]),
        ),
      ),
    ).toEqual(['newValue'])
  })
})

describe("an empty read after a file's event", () => {
  onFakeClock()
  const markerOf = (spec: string): Planner => ({
    name: 'reader',
    tier: 0,
    gate: () => true,
    plan() {},
    async policy(_plan, _output, _edges, ctx) {
      const id = await ctx.resolve(spec)
      await ctx.targetMarker(id!)
    },
  })
  const own = (): Planner => ({
    name: 'own',
    tier: 0,
    gate: () => true,
    plan(ctx) {
      ctx.setFacts('own', true)
    },
  })
  const files = {
    '/app/dep.ts': 'export const oldValue = 1\n',
    '/app/page.ts': "import * as dep from './dep'\nexport const x = dep\n",
  }
  async function settlesAtOnce(pending: Promise<unknown>) {
    let done = false
    void pending.then(() => (done = true))
    await turn()
    return { done, timers: vi.getTimerCount() }
  }

  async function emptied(host: MemoryHost) {
    await host.compile('/app/dep.ts', [own()])
    host.write('/app/dep.ts', '')
    const event = invalidate(
      host.caches,
      { path: '/app/dep.ts', kind: 'change' },
      host,
    )
    expect(await settlesAtOnce(event)).toEqual({ done: false, timers: 1 })
    await settled(event)
  }
  it('a later in-place save of a file emptied before: the importer reads the saved text', async () => {
    const host = memoryHost(files)
    await emptied(host)
    const reader = exportsReader(true)
    const compiling = host.compile('/app/page.ts', [reader.planner()])
    await reader.reached
    saveInPlace(host, '/app/dep.ts', 'export const newValue = 2\n')
    await invalidate(host.caches, { path: '/app/dep.ts', kind: 'change' }, host)
    reader.proceed()
    expect(messagesOf(await settled(compiling))).toEqual(['newValue'])
  })

  it('a read that finds text ends what an event confirmed empty', async () => {
    const host = memoryHost(files)
    await emptied(host)
    // no event: the watcher's throttle
    host.write('/app/dep.ts', 'export const newValue = 2\n')
    const read = exportsReader().planner
    expect(messagesOf(await host.compile('/app/page.ts', [read()]))).toEqual([
      'newValue',
    ])
    saveInPlace(host, '/app/dep.ts', 'export const newer = 3\n')
    const published = invalidate(
      host.caches,
      { path: '/app/dep.ts', kind: 'registry' },
      host,
    )
    expect((await settlesAtOnce(published)).done).toBe(false)
    await settled(published)
    expect(
      messagesOf(await settled(host.compile('/app/page.ts', [read()]))),
    ).toEqual(['newer'])
  })

  it("an asset's next read after its event schedules no wait", async () => {
    const host = memoryHost({
      '/app/page.ts': "import './style.css'\nexport const ok = 1\n",
      '/app/style.css': 'body { color: red }\n',
    })
    await host.compile('/app/page.ts', [markerOf('./style.css')])
    host.write('/app/style.css', 'body { color: blue }\n')
    const compiling = invalidate(
      host.caches,
      { path: '/app/style.css', kind: 'change' },
      host,
    ).then(() => host.compile('/app/page.ts', [markerOf('./style.css')]))
    expect(await settlesAtOnce(compiling)).toEqual({ done: true, timers: 0 })
  })

  it('an empty code file is read once per event, its retries included', async () => {
    const host = memoryHost({
      '/app/page.ts': "import './empty'\nexport const ok = 1\n",
      '/app/empty.ts': 'export const v = 1\n',
    })
    await host.compile('/app/page.ts', [markerOf('./empty')])
    host.write('/app/empty.ts', '')
    const event = invalidate(
      host.caches,
      { path: '/app/empty.ts', kind: 'change' },
      host,
    )
    expect(await settlesAtOnce(event)).toEqual({ done: false, timers: 1 })
    await vi.advanceTimersByTimeAsync(100)
    expect(await settlesAtOnce(event)).toEqual({ done: true, timers: 0 })
    expect(
      await settlesAtOnce(host.compile('/app/page.ts', [markerOf('./empty')])),
    ).toEqual({ done: true, timers: 0 })
  })
})
