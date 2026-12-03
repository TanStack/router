/**
 * An export resolver bounded to some modules beside the unbounded lookup of
 * the same barrel, and builder values read through destructuring. Sole
 * coverage: no oracle input tells these answers apart yet.
 */
import { describe, expect, it } from 'vitest'
import { MemoryHost } from './helpers'
import type { Planner, RecognizerTable } from '../src/compiler'

const TABLE: RecognizerTable = {
  factories: {
    'toy-start': {
      createServerFn: 'serverFn',
      createIsomorphicFn: 'isoFn',
      createServerOnlyFn: 'serverOnly',
      createStart: 'start',
    },
  },
  terminal: { serverFn: 'serverFn', isoFn: 'isoFn', middleware: 'middleware' },
  builderLinks: {
    serverFn: { middleware: 'both', validator: 'server', handler: 'server' },
    middleware: { middleware: 'both', server: 'server', client: 'both' },
    isoFn: { server: 'server', client: 'client' },
  },
  envOnlyKinds: { serverOnly: 'server' },
  startKind: 'start',
  startMembers: { createMiddleware: 'middleware' },
}

describe('export resolution', () => {
  it('a resolver within some modules leaves a re-export of another unresolved and skips its star, apart from the full memo', async () => {
    const host = new MemoryHost({
      files: {
        '/app/barrel.ts': `export { createServerFn } from './lib/named'\nexport * from './lib/star'\n`,
        '/app/lib/named.ts': `export { createServerFn } from 'toy-start'\n`,
        '/app/lib/star.ts': `export { createServerOnlyFn } from 'toy-start'\n`,
      },
      recognizer: TABLE,
    })
    const seen: Record<string, unknown> = {}
    const planner: Planner = {
      name: 'toy-within',
      tier: 1,
      gate: () => true,
      async prefetch(_t0, ctx) {
        const target = (await ctx.resolve('./barrel'))!
        const within = ctx.resolver.within((id) => !id.includes('/lib/'))
        seen.withinNamed = await within.resolve(target, 'createServerFn')
        seen.withinStar = await within.resolve(target, 'createServerOnlyFn')
        seen.named = await ctx.resolver.resolve(target, 'createServerFn')
        seen.star = await ctx.resolver.resolve(target, 'createServerOnlyFn')
      },
      plan() {},
    }
    await host.compile('/app/m.ts', [planner], {
      code: `import { createServerFn } from './barrel'\nexport const x = createServerFn\n`,
    })
    expect(seen).toMatchObject({
      withinNamed: {
        k: 'found',
        value: { t: 'importRef', specifier: './lib/named' },
      },
      withinStar: { k: 'absent' },
      named: { k: 'found', value: { t: 'factory', kind: 'serverFn' } },
      star: { k: 'found', value: { t: 'factory', kind: 'serverOnly' } },
    })
  })
})

describe('recognizer tables', () => {
  // a kind is a key of the tables: one named like a member of
  // `Object.prototype` is no entry of them
  it('give a kind named `constructor` no entry it does not have', async () => {
    const host = new MemoryHost({
      files: {
        '/app/lib.ts': `import { make } from 'toy-kinds'\nexport const x = make()\n`,
      },
      recognizer: {
        factories: { 'toy-kinds': { make: 'constructor' } },
        terminal: {},
        envOnlyKinds: {},
        builderLinks: {},
      },
    })
    let seen: unknown
    const planner: Planner = {
      name: 'toy-kinds',
      tier: 1,
      gate: () => true,
      async prefetch(_t0, ctx) {
        seen = await ctx.resolver.resolve((await ctx.resolve('./lib'))!, 'x')
      },
      plan() {},
    }
    await host.compile('/app/m.ts', [planner], {
      code: `export { x } from './lib'\n`,
    })
    expect(seen).toMatchObject({ k: 'found', value: { t: 'unknown' } })
  })
})
