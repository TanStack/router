/**
 * Server-only text a planner's `serverCode` recorder finds fails a client
 * compile that emits it in any output (throws in tests, errors for users).
 */
import { describe, expect, it, vi } from 'vitest'
import {
  MemoryHost,
  dedent,
  envInfo,
  findRouteOptions,
  toySplitPlanner,
} from './helpers'
import type * as Helpers from './helpers'
import type { PlanContext, Planner } from '../src/compiler'

/** The range of the first `needle` in `code`. */
function rangeOf(code: string, needle: string) {
  const start = code.indexOf(needle)
  if (start === -1) {
    throw new Error(`needle not found: ${needle}`)
  }
  return { start, end: start + needle.length }
}

const PATH = '/app/src/route.tsx'
const SECRET = `() => 'SERVER_SECRET'`
const CODE = dedent(`
  import { createFileRoute } from 'toy-router'
  import { onServer } from 'toy-start'
  const h = () => 'other'
  export const Route = createFileRoute('/')({
    component: () => onServer(${SECRET}) + onServer(h),
  })
`)
const SUBJECT = 'the toy handler'
const CHUNK = `${PATH}?tsr-split=component`

const secret = (code: string) => rangeOf(code, SECRET)

/** The argument of `onServer(h)`. */
const reference = (code: string) => {
  const h = rangeOf(code, 'onServer(h)')
  return { start: h.start + 'onServer('.length, end: h.end - 1 }
}

const recording = (
  plan: (ctx: PlanContext) => void,
  range: (code: string) => { start: number; end: number } = secret,
): Planner => ({
  name: 'toy-server-only',
  tier: 1,
  gate: () => true,
  plan(ctx) {
    if (findRouteOptions(ctx)) {
      plan(ctx)
    }
  },
  serverCode: (ctx) =>
    findRouteOptions(ctx)
      ? [{ range: range(ctx.analysis.source.code), subject: SUBJECT }]
      : [],
})

/** Replaces the text in the env output only. */
const envStub = (ctx: PlanContext) =>
  ctx.rewrites.placeholder({
    range: secret(ctx.analysis.source.code),
    body: [{ k: 'text', parts: ['stub()'] }],
    scope: ['env'],
    by: 'toy-server-only',
  })

/** Plans that leave the text in the split chunk. */
const CASES: Array<{
  name: string
  plan: (ctx: PlanContext) => void
  range?: (code: string) => { start: number; end: number }
}> = [
  {
    name: 'nothing removes it',
    plan: () => {},
  },
  {
    name: 'only the env output replaces it',
    plan: envStub,
  },
  {
    name: 'a reference in it renders, rewritten',
    plan: (ctx) => {
      const ident = reference(ctx.analysis.source.code)
      const node = ctx.t1.nodeAt(ident.start)!
      const binding = ctx.analysis.file.referenceOf(node)!.binding!
      ctx.replace({
        node,
        body: [
          {
            k: 'ref',
            range: ident,
            to: { sym: ctx.symbols.ofBinding(binding) },
            ctx: 'plain',
          },
        ],
        by: 'toy-server-only',
      })
    },
    range: reference,
  },
]

const compileAll = async (
  host: MemoryHost,
  planner: Planner,
): Promise<
  Array<Awaited<ReturnType<MemoryHost['compile']>> & { code: string }>
> => {
  const planners = [toySplitPlanner(), planner]
  const env = { env: envInfo({ mode: 'build' }) }
  const out = []
  for (const id of [PATH, CHUNK]) {
    out.push((await host.compile(id, planners, env))!)
  }
  return out
}

describe('the server-code check', () => {
  it.each(CASES)(
    'server-only text recorded by a planner: $name',
    async ({ plan, range }) => {
      const host = new MemoryHost({ files: { [PATH]: CODE } })
      await expect(compileAll(host, recording(plan, range))).rejects.toThrow(
        `server code in a client output: ${CHUNK} holds ${SUBJECT}`,
      )
    },
  )

  it('a compile that already holds an error is not checked', async () => {
    const host = new MemoryHost({ files: { [PATH]: CODE } })
    const refusal = {
      severity: 'error' as const,
      message: 'refused',
      range: secret(CODE),
      by: 'toy-server-only',
    }
    const outputs = await compileAll(
      host,
      recording((ctx) => ctx.diagnostic(refusal)),
    )
    expect(outputs[1]!.code).toContain('SERVER_SECRET')
    for (const out of outputs) {
      expect(out.diagnostics).toEqual([refusal])
    }
  })

  // a generated unit's own text maps where its debugger points: no source text
  it('passes a generated unit whose text maps inside a recorded text', async () => {
    const code = 'export const a = [12345, 67890]\n'
    const planner = recorder(code, ['12345'], (ctx) => {
      const at = code.indexOf('12345')
      ctx.replace({
        node: ctx.t1.nodeAt(at)!,
        body: [{ k: 'text', parts: ['null'] }],
        by: 'toy-server-only',
      })
      ctx.rewrites.addGenerated({
        body: [
          { k: 'text', parts: ['console.log("client stub")\n'], mapTo: at },
        ],
        declares: [],
        effectful: true,
        anchor: { k: 'end' },
        home: 'env',
        by: 'toy-server-only',
      })
    })
    const host = new MemoryHost({ files: { '/app/mod.ts': code } })
    const out = await host.compile('/app/mod.ts', [planner], {
      env: envInfo({ mode: 'build' }),
    })
    expect(out!.code).not.toContain('12345')
    expect(out!.diagnostics).toEqual([])
  })
})

/** A planner recording each of `needles` in `code` as server-only text. */
const recorder = (
  code: string,
  needles: Array<string>,
  plan: (ctx: PlanContext) => void = () => {},
): Planner => ({
  name: 'toy-server-only',
  tier: 1,
  gate: () => true,
  plan,
  serverCode: () =>
    needles.map((n) => ({ range: rangeOf(code, n), subject: SUBJECT })),
})

/** Runs `test` against the helpers of users' runs (self-checks off). */
async function inUsersRuns(test: (users: typeof Helpers) => Promise<void>) {
  vi.stubEnv('TSR_COMPILER_VERIFY', undefined)
  vi.resetModules()
  try {
    await test(await import('./helpers'))
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
}

describe("the server-code check in users' runs", () => {
  it('fails the module, naming the file (absolute: the host has no root), the place and the output', () =>
    inUsersRuns(async (users) => {
      const host = new users.MemoryHost({ files: { [PATH]: CODE } })
      const env = { env: users.envInfo({ mode: 'build' }) }
      const out = await host.compile(
        PATH,
        [users.toySplitPlanner(), recording(() => {})],
        env,
      )
      expect(out!.diagnostics).toEqual([
        {
          severity: 'error',
          code: 'server-code-in-client',
          by: 'core',
          range: secret(CODE),
          message:
            'Internal compiler error in /app/src/route.tsx: the toy handler would be included in the client output /app/src/route.tsx?tsr-split=component, so the build stops. Please report it at https://github.com/TanStack/router/issues with this file.',
        },
      ])
    }))

  it('reports each recorded text a segment holds', () =>
    inUsersRuns(async (users) => {
      const code = 'export const a = [12345, 67890]\n'
      const host = new users.MemoryHost({ files: { '/app/mod.ts': code } })
      const out = await host.compile(
        '/app/mod.ts',
        [recorder(code, ['12345', '67890'])],
        { env: users.envInfo({ mode: 'build' }) },
      )
      expect(out!.diagnostics.map((d) => d.range)).toEqual([
        rangeOf(code, '12345'),
        rangeOf(code, '67890'),
      ])
    }))

  // a derived id keeps a trailing language key last (`deriveId`)
  it('names a derived output by the file and its query', () =>
    inUsersRuns(async (users) => {
      class RootedHost extends users.MemoryHost {
        readonly root = '/app'
      }
      const host = new RootedHost({ files: { '/app/src/Page.vue': CODE } })
      const out = await host.compile(
        '/app/src/Page.vue?vue&type=script&lang.tsx',
        [users.toySplitPlanner(), recording(() => {})],
        { env: users.envInfo({ mode: 'build' }) },
      )
      expect(out!.diagnostics.map((d) => d.message)).toEqual([
        expect.stringContaining(
          'Internal compiler error in src/Page.vue: the toy handler would be included in the client output src/Page.vue?vue&type=script&tsr-split=component&lang.tsx,',
        ),
      ])
    }))
})
