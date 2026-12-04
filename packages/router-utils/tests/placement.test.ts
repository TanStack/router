/**
 * Placement of a lazy module's region: a function passed to a call that only
 * reads module state gets no fallback. Sole coverage: no Start input asserts
 * a handler reading reassigned module state goes to its lazy module.
 */
import { describe, expect, it } from 'vitest'
import { MemoryHost, dedent, envInfo, toySplitPlanner } from './helpers'
import type { Planner } from '../src/compiler'

describe('functions held, passed or called at load', () => {
  const lib = { '/app/lib.ts': 'export const f = (x: unknown) => x\n' }
  const compile = (code: string, planners: Array<Planner>) =>
    new MemoryHost({ files: { '/app/route.tsx': code, ...lib } }).compile(
      '/app/route.tsx',
      planners,
      { env: envInfo({ mode: 'build' }) },
    )

  it('reports no fallback for a custom region that is a function passed to a call', async () => {
    const argument = '() => String(n)'
    const code = dedent(`
        import { createFileRoute } from 'toy-router'
        import { f } from './lib'
        let n = 0
        export function inc() { n++ }
        export const job = f(${argument})
        export const Route = createFileRoute('/')({ component: () => null })
      `)
    // as Start's lazy handler module
    const region: Planner = {
      name: 'toy-region',
      tier: 1,
      gate: () => true,
      plan(ctx) {
        const start = ctx.analysis.source.code.indexOf(argument)
        const range = { start, end: start + argument.length }
        const fallback = ctx.fallbackAt(range, 'custom') !== undefined
        ctx.setFacts('toy-region', { fallback })
        if (fallback) {
          return
        }
        const out = ctx.declareOutput({
          kind: 'custom',
          key: 'handler',
          derived: { kind: 'handler', value: '' },
        })
        const id = ctx.region(range, 'custom')
        const owner = ctx.rewrites.addGenerated({
          body: [
            { k: 'text', parts: ['export const handler = '] },
            { k: 'region', id },
            { k: 'text', parts: ['\n'] },
          ],
          declares: [],
          effectful: false,
          anchor: { k: 'end' },
          home: out,
          by: 'toy-region',
        })
        ctx.addRoot(out, { t: 'gen', id: owner })
        ctx.rewrites.claim({
          region: id,
          owner,
          placeholder: [{ k: 'text', parts: ['() => null'] }],
          by: 'toy-region',
        })
      },
    }
    const main = await compile(code, [toySplitPlanner(), region])
    expect(main?.facts.planners['toy-region']).toEqual({
      fallback: false,
    })
  })
})
