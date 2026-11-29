import { describe, expect, it } from 'vitest'
import { parseSync } from 'vite'
import { MemoryHost } from './helpers'
import type { PlanContext, Planner } from '../src/compiler'
import type { Node } from 'yuku'

// Renderer contracts for any planner's edits, inserts and generated units,
// checked as text and re-parsed. Sole coverage: no shipped planner writes these.

const planner = (plan: (ctx: PlanContext) => void): Planner => ({
  name: 'toy-emit',
  tier: 1,
  gate: () => true,
  plan,
})

/** The call expression whose callee starts at the `nth` occurrence of `callee(`. */
function callOf(ctx: PlanContext, callee: string, nth = 0): Node {
  const code = ctx.analysis.source.code
  let at = -1
  for (let i = 0; i <= nth; i++) {
    at = code.indexOf(`${callee}(`, at + 1)
  }
  const call = ctx.t1.parentOf(ctx.t1.nodeAt(at)!)
  if (call?.type !== 'CallExpression') {
    throw new Error(`no call of ${callee}`)
  }
  return call
}

/** `wrap(x)` → `x`: the call replaced by the argument it keeps. */
const unwrap = (ctx: PlanContext, call: Node) => {
  if (call.type !== 'CallExpression') {
    throw new Error('not a call')
  }
  ctx.replaceExpression({
    node: call,
    with: { k: 'kept', node: call.arguments[0]! },
    by: 'toy-emit',
  })
}

async function envOf(code: string, plan: (ctx: PlanContext) => void) {
  const out = await new MemoryHost({
    files: { '/app/mod.ts': code },
  }).compile('/app/mod.ts', [planner(plan)])
  const result = parseSync('mod.ts', out!.code, {
    lang: 'ts',
    sourceType: 'module',
  })
  expect(result.errors, out!.code).toEqual([])
  return out!.code
}

/** `code`'s program without positions, parentheses, empty statements or a literal's spelling. */
function programOf(code: string): unknown {
  const { program, errors } = parseSync('mod.ts', code, {
    lang: 'ts',
    sourceType: 'module',
  })
  expect(errors, code).toEqual([])
  const strip = (n: unknown): unknown => {
    if (Array.isArray(n)) {
      return n
        .filter((x: { type?: string } | null) => x?.type !== 'EmptyStatement')
        .map(strip)
    }
    if (n === null || typeof n !== 'object') {
      return n
    }
    const node = n as Record<string, unknown>
    if (node.type === 'ParenthesizedExpression') {
      return strip(node.expression)
    }
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(node)) {
      if (k !== 'start' && k !== 'end' && k !== 'range' && k !== 'raw') {
        out[k] = strip(v)
      }
    }
    return out
  }
  return strip(program.body)
}

/** `code` is `expected`, whitespace, parentheses and semicolons that change nothing aside. */
const expectProgram = (code: string, expected: string) =>
  expect(programOf(code), code).toEqual(programOf(expected))

describe('statement separation', () => {
  it('puts a `;` between a generated unit and a first statement whose first token continues it', async () => {
    const code = await envOf('wrap(() => 1)()\n', (ctx) => {
      ctx.rewrites.addGenerated({
        body: [{ k: 'text', parts: ['const g = init()\n'] }],
        declares: [],
        effectful: true,
        anchor: { k: 'after-header' },
        home: 'env',
        by: 'toy-emit',
      })
      unwrap(ctx, callOf(ctx, 'wrap'))
    })
    expectProgram(code, 'const g = init();\n(() => 1)()\n')
  })
})
