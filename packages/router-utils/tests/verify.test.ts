// The output verifier (`TSR_COMPILER_VERIFY=1` in tests) fails a compile
// whose planner emits broken glue between one file's outputs.
import { describe, expect, it } from 'vitest'
import { sameFileSpecifier } from '../src/compiler'
import { MemoryHost, dedent, envInfo, toySplitPlanner } from './helpers'
import type { OutputId, PlanContext, Planner } from '../src/compiler'

const CODE = dedent(`
  import { createFileRoute } from 'toy-router'
  export function Card() { return 'card' }
  export function Badge() { return 'badge' }
  function Page() { return Card() + Badge() }
  export const Route = createFileRoute('/')({ component: Page })
`)

const idOf = (ctx: PlanContext, output: OutputId) =>
  output === 'env' ? ctx.identity.canonicalId : output.slice('derived:'.length)

/** Adds `import { <imported> as <local> } from '<to>'` plus `<use>` to `home`. */
function brokenGlue(
  ctx: PlanContext,
  home: OutputId,
  to: OutputId,
  imported: string,
  use: (local: string) => string,
) {
  const local = ctx.names.alloc(`__broken${imported}`)
  const specifier = sameFileSpecifier(idOf(ctx, to))
  ctx.rewrites.addGenerated({
    body: [{ k: 'text', parts: [use(local.name)] }],
    declares: [],
    effectful: true,
    anchor: { k: 'end' },
    home,
    by: 'toy-broken-glue',
    imports: [
      {
        names: [{ imported, local: local.sym }],
        spec: {
          k: 'spec',
          specifier,
          edgeKey: ctx.edgeKey(specifier, 'static', 'runtime'),
        },
      },
    ],
  })
}

const brokenPlanner = (edit: (ctx: PlanContext) => void): Planner => ({
  name: 'toy-broken-glue',
  tier: 1,
  gate: () => true,
  plan(ctx) {
    edit(ctx)
  },
})

const chunkOf = (ctx: PlanContext): OutputId =>
  `derived:${ctx.identity.canonicalId}?tsr-split=component`

/** Adds `export { <name> } from '<to>'` to `home`. */
function brokenReexport(
  ctx: PlanContext,
  home: OutputId,
  to: OutputId,
  name: string,
) {
  const specifier = sameFileSpecifier(idOf(ctx, to))
  ctx.rewrites.addGenerated({
    body: [
      { k: 'text', parts: [`export { ${name} } from `] },
      {
        k: 'spec',
        specifier,
        edgeKey: ctx.edgeKey(specifier, 'reexport', 'runtime'),
      },
      { k: 'text', parts: ['\n'] },
    ],
    declares: [],
    effectful: true,
    anchor: { k: 'end' },
    home,
    by: 'toy-broken-glue',
  })
}

function brokenText(ctx: PlanContext, home: OutputId, text: string) {
  ctx.rewrites.addGenerated({
    body: [{ k: 'text', parts: [text] }],
    declares: [],
    effectful: true,
    anchor: { k: 'end' },
    home,
    by: 'toy-broken-glue',
  })
}

const CASES: Array<{
  check: string
  error: string
  edit: (ctx: PlanContext) => void
}> = [
  {
    check:
      '(a) generated text assigning a binding it imports from the env module',
    error: 'assigns the imported binding',
    edit: (ctx) =>
      brokenGlue(ctx, chunkOf(ctx), 'env', 'Card', (l) => `${l} = null\n`),
  },
  {
    check:
      '(c) generated text in a derived output naming a module binding it neither declares nor imports',
    error: 'which it neither declares nor imports',
    edit: (ctx) =>
      brokenText(ctx, chunkOf(ctx), 'console.log(createFileRoute)\n'),
  },
  {
    check: 'parse: generated text that is no syntax',
    error: 'the output does not parse',
    edit: (ctx) => brokenText(ctx, chunkOf(ctx), 'const = )(\n'),
  },
  {
    check: '(f) planner facts that are not JSON data',
    error: 'the planner facts are not JSON data',
    edit: (ctx) =>
      ctx.setFacts('toy-broken-glue', { value: undefined } as never),
  },
  {
    check: '(e) a declarator binding nothing the source does not have',
    error: 'keeps the initialiser of a declarator binding nothing',
    edit: (ctx) => brokenText(ctx, chunkOf(ctx), 'const {} = globalThis\n'),
  },
  {
    check: '(b) an import of a name its home output does not export',
    error: 'which does not export it',
    edit: (ctx) =>
      brokenGlue(
        ctx,
        chunkOf(ctx),
        'env',
        'NOPE',
        (l) => `console.log(${l})\n`,
      ),
  },
  {
    check: '(b) a re-export of a name its home output does not export',
    error: 're-exports NOPE from env, which does not export it',
    edit: (ctx) => brokenReexport(ctx, chunkOf(ctx), 'env', 'NOPE'),
  },
  {
    check: '(b) an import of a derived id the plan has no output for',
    error: 'which is no output of the module',
    edit: (ctx) =>
      brokenGlue(
        ctx,
        chunkOf(ctx),
        `derived:${ctx.identity.canonicalId}?tsr-split=loader`,
        'loader',
        (l) => `console.log(${l})\n`,
      ),
  },
  {
    check:
      '(b) a default import from an output whose only `export *` names no default',
    error: 'imports default from env, which does not export it',
    edit: (ctx) => {
      brokenText(ctx, 'env', "export * from './other'\n")
      brokenGlue(
        ctx,
        chunkOf(ctx),
        'env',
        'default',
        (l) => `console.log(${l})\n`,
      )
    },
  },
  {
    check:
      '(b) an import from an output whose only `export *` is type-only, of a name it does not export',
    error: 'imports NOPE from env, which does not export it',
    edit: (ctx) => {
      brokenText(ctx, 'env', "export type * from './other'\n")
      brokenGlue(
        ctx,
        chunkOf(ctx),
        'env',
        'NOPE',
        (l) => `console.log(${l})\n`,
      )
    },
  },
  {
    check: '(f) planner facts JSON cannot hold',
    error: 'the planner facts are not JSON data',
    edit: (ctx) => ctx.setFacts('toy-broken-glue', { value: 1n } as never),
  },
]

// a `!` path imports its outputs by basename
describe.each(['/app/src', '/app/s!rc'])('the verifier under %s', (dir) => {
  const path = `${dir}/route.tsx`
  const compile = (edit: (ctx: PlanContext) => void) => {
    const host = new MemoryHost({ files: { [path]: CODE } })
    return host.compile(path, [toySplitPlanner(), brokenPlanner(edit)], {
      env: envInfo({ mode: 'build' }),
    })
  }

  // the bundler erases a type-only import: no output needs the export
  it.each([
    ['relative', './route.tsx'],
    ['absolute', `${dir}/route.tsx`],
  ])('passes a type-only import of the module itself (%s)', async (_, from) => {
    const host = new MemoryHost({
      files: {
        [path]: dedent(`
          import { createFileRoute } from 'toy-router'
          import type { Props } from '${from}'
          export interface Props { n: number }
          export const Route = createFileRoute('/')({ component: (p: Props) => p.n })
        `),
      },
    })
    const out = await host.compile(path, [toySplitPlanner()], {
      env: envInfo({ mode: 'build' }),
    })
    expect(out!.diagnostics).toEqual([])
  })

  // TypeScript elides an import only types read (no `import type` needed)
  it('passes an import of the module itself only types read', async () => {
    const host = new MemoryHost({
      files: {
        [path]: dedent(`
          import { createFileRoute } from 'toy-router'
          import { Props as Local } from './route.tsx'
          export interface Props { n: number }
          export const f = (p: Local) => p.n
          export const Route = createFileRoute('/')({ component: () => 'page' })
        `),
      },
    })
    const out = await host.compile(path, [toySplitPlanner()], {
      env: envInfo({ mode: 'build' }),
    })
    expect(out!.diagnostics).toEqual([])
  })

  it.each(CASES)('fails $check', async ({ edit, error }) => {
    await expect(compile(edit)).rejects.toThrow(error)
  })

  // a Solid directive reads its function: the import is no type-only one
  it('fails (b) an import only a Solid directive reads, of a name its home output does not export', async () => {
    const host = new MemoryHost({ files: { [path]: CODE }, jsx: 'solid' })
    const broken = brokenPlanner((ctx) =>
      brokenGlue(
        ctx,
        chunkOf(ctx),
        'env',
        'NOPE',
        (l) => `export const Tip = () => <p use:${l} />\n`,
      ),
    )
    await expect(
      host.compile(path, [toySplitPlanner(), broken], {
        env: envInfo({ mode: 'build' }),
      }),
    ).rejects.toThrow('imports NOPE from env, which does not export it')
  })
})

// SPEC G16: the core removes the declarator of a `var` only erased code read
describe('the verifier on a var only erased code read', () => {
  const path = '/app/src/route.tsx'
  const code = dedent(`
    import { secret } from './secret'
    if (true) { var hidden = secret() }
    console.log(hidden)
  `)
  const eraser: Planner = {
    name: 'toy-eraser',
    tier: 1,
    gate: () => true,
    plan(ctx) {
      const { t1 } = ctx
      // (`console.log(hidden)`: the call around its callee's object)
      const call = t1.parentOf(
        t1.parentOf(t1.nodeAt(code.indexOf('console'))!)!,
      )!
      ctx.replace({
        node: call,
        body: [],
        by: 'toy-eraser',
      })
      brokenText(ctx, 'env', 'var hidden = 1\n')
    },
  }

  it('fails a declaration of it in the env module', async () => {
    const host = new MemoryHost({ files: { [path]: code } })
    const compile = host.compile(path, [eraser], {
      env: envInfo({ mode: 'build' }),
    })
    await expect(compile).rejects.toThrow(
      'declares hidden, which only erased code read',
    )
  })
})

// (d) counts each emission, not each output holding one
it('fails an effect emitted twice in one output', async () => {
  const code = dedent(`
    import { tick } from './tick'
    tick();
  `)
  const doubler: Planner = {
    name: 'toy-doubler',
    tier: 1,
    gate: () => true,
    plan(ctx) {
      const at = code.indexOf('tick();')
      const statement = ctx.t1.parentOf(ctx.t1.parentOf(ctx.t1.nodeAt(at)!)!)!
      const range = { start: statement.start, end: statement.end }
      ctx.replace({
        node: statement,
        body: [
          { k: 'slice', range },
          { k: 'slice', range },
        ],
        by: 'toy-doubler',
      })
    },
  }
  const host = new MemoryHost({ files: { '/app/mod.ts': code } })
  const compile = host.compile('/app/mod.ts', [doubler], {
    env: envInfo({ mode: 'build' }),
  })
  await expect(compile).rejects.toThrow('is emitted 2 times (expected 1)')
})

// a `<Hydrate>` chunk's wrapper maps inside the statement it claims part of
it('passes a derived output whose generated text maps inside a statement it claims part of', async () => {
  const code = dedent(`
    import { register } from './register'
    register(() => 'inner')
  `)
  const claimer: Planner = {
    name: 'toy-claimer',
    tier: 1,
    gate: () => true,
    plan(ctx) {
      const at = code.indexOf("'inner'")
      const range = { start: at, end: at + "'inner'".length }
      const output = ctx.declareOutput({
        kind: 'custom',
        key: 'claimed',
        derived: { kind: 'split', value: 'claimed' },
      })
      const region = ctx.region(range, 'custom')
      const owner = ctx.rewrites.addGenerated({
        body: [
          {
            k: 'text',
            parts: ['export const value = '],
            mapTo: code.indexOf('() =>'),
          },
          { k: 'region', id: region },
          { k: 'text', parts: ['\n'] },
        ],
        declares: [ctx.names.alloc('value').sym],
        effectful: false,
        anchor: { k: 'end' },
        home: output,
        by: 'toy-claimer',
      })
      ctx.rewrites.claim({
        region,
        owner,
        placeholder: [{ k: 'text', parts: ['null'] }],
        by: 'toy-claimer',
      })
    },
  }
  const host = new MemoryHost({ files: { '/app/mod.ts': code } })
  const out = await host.compile('/app/mod.ts', [claimer], {
    env: envInfo({ mode: 'build' }),
  })
  expect(out!.code).toContain('register(() => null)')
})
