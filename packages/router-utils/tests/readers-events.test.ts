/**
 * A Vite dev server's file events as the reader map's hooks receive them
 * (`readersHotUpdate` per environment, `readersWatchChange`): every
 * environment invalidates the readers whose answers changed. Sole coverage:
 * no dev server orders its environments' hooks, holds 33 events between
 * them, or holds a compile at a chosen await.
 */
import { describe, expect, it } from 'vitest'

import { readersHotUpdate, readersWatchChange } from '../src/compiler'
import { MemoryHost, envInfo, evictedBy } from './helpers'
import type { Planner } from '../src/compiler'

const ssr = envInfo({ name: 'ssr', type: 'server' })

/** Reads the marker of each import's target; `seen` gets `name:marker` per read. */
function markerReader(
  seen: Array<string> = [],
  name = 'r',
  before?: Promise<void>,
  after?: Promise<void>,
): Planner {
  return {
    name: 'marker-reader',
    tier: 0,
    gate: () => true,
    async prefetch(t0, ctx) {
      await before
      for (const i of t0.imports) {
        const r = await ctx.resolve(i.specifier)
        if (r) {
          seen.push(`${name}:${await ctx.parts.marker(r)}`)
        }
      }
      await after
    },
  }
}

interface FakeNode {
  id: string
  url: string
  file: string
  importers: Set<FakeNode>
}

/** A Vite dev environment's module graph, recording the modules it invalidated. */
function fakeEnvironment(name: string) {
  const invalidated: Array<string> = []
  const nodes = new Map<string, FakeNode>()
  const node = (id: string): FakeNode => {
    let n = nodes.get(id)
    if (!n) {
      n = { id, url: id, importers: new Set(), file: id.split('?')[0]! }
      nodes.set(id, n)
    }
    return n
  }
  return {
    invalidated,
    node,
    environment: {
      name,
      config: {},
      moduleGraph: {
        getModulesByFile: (file: string) => new Set([node(file)]),
        getModuleById: (id: string) => node(id),
        invalidateModule: (m: FakeNode) => {
          invalidated.push(m.id)
        },
      },
      transformRequest: () => Promise.resolve(undefined),
    },
  }
}

function hotUpdate(
  host: MemoryHost,
  env: ReturnType<typeof fakeEnvironment>,
  path: string,
  timestamp: number,
) {
  return readersHotUpdate(
    env.environment,
    host.caches,
    { path, kind: 'change' },
    [env.node(path)],
    { timestamp, read: () => host.files[path] ?? '' },
    () => host,
  )
}

const serverOnly = `import 'server-only'\nexport const v = 1\n`

describe('a file event', () => {
  it('evicts the readers of a query-qualified id of the file', async () => {
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import { v } from './dep.ts?x'\nexport const a = v\n`,
        '/app/dep.ts': 'export const v = 1\n',
      },
      resolve: (s) => (s === './dep.ts?x' ? '/app/dep.ts?x' : null),
    })
    const seen: Array<string> = []
    await host.compile('/app/a.ts', [markerReader(seen)])
    host.write('/app/dep.ts', serverOnly)
    expect(
      await evictedBy(
        host.caches,
        { path: '/app/dep.ts', kind: 'change' },
        host,
      ),
    ).toEqual(['/app/a.ts'])
    await host.compile('/app/a.ts', [markerReader(seen)])
    expect(seen).toEqual(['r:null', 'r:server-only'])
  })

  it("reaches a later environment's hook after more than 32 other events", async () => {
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import { v } from './dep'\nexport const a = v\n`,
        '/app/dep.ts': 'export const v = 1\n',
      },
    })
    await host.compile('/app/a.ts', [markerReader()])
    await host.compile('/app/a.ts', [markerReader()], { env: ssr })
    host.write('/app/dep.ts', serverOnly)
    const client = fakeEnvironment('client')
    const server = fakeEnvironment('ssr')
    await hotUpdate(host, client, '/app/dep.ts', 1000)
    for (let i = 0; i < 33; i++) {
      host.write(`/app/other${i}.ts`, 'export {}\n')
      await hotUpdate(host, client, `/app/other${i}.ts`, 2000 + i)
    }
    await hotUpdate(host, server, '/app/dep.ts', 1000)
    expect(client.invalidated).toContain('/app/a.ts')
    expect(server.invalidated).toContain('/app/a.ts')
  })

  it("evicts a reader of the file's names when its only export becomes the empty string", async () => {
    const namesReader: Planner = {
      name: 'names-reader',
      tier: 0,
      gate: () => true,
      async prefetch(t0, ctx) {
        for (const i of t0.imports) {
          const r = await ctx.resolve(i.specifier)
          if (r) {
            await ctx.parts.names(r)
          }
        }
      },
    }
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import * as dep from './dep'\nexport const a = dep\n`,
        '/app/dep.ts': 'export {}\n',
      },
    })
    await host.compile('/app/a.ts', [namesReader])
    host.write('/app/dep.ts', `const x = 1\nexport { x as '' }\n`)
    expect(
      await evictedBy(
        host.caches,
        { path: '/app/dep.ts', kind: 'change' },
        host,
      ),
    ).toEqual(['/app/a.ts'])
  })
})

describe("a virtual module's update", () => {
  it("evicts its readers in every environment's hook", async () => {
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import { v } from 'virtual:v'\nexport const a = v\n`,
      },
      resolve: (s) => (s === 'virtual:v' ? 'virtual:v' : null),
      virtual: { 'virtual:v': 'export const v = 1\n' },
    })
    await host.compile('/app/a.ts', [markerReader()])
    await host.compile('/app/a.ts', [markerReader()], { env: ssr })
    const client = fakeEnvironment('client')
    const server = fakeEnvironment('ssr')
    // the module's `load` watched the file: Vite records it as an importer
    for (const env of [client, server]) {
      env.node('/app/v.json').importers.add(env.node('virtual:v'))
    }
    await hotUpdate(host, client, '/app/v.json', 1)
    await hotUpdate(host, server, '/app/v.json', 1)
    expect(client.invalidated).toContain('/app/a.ts')
    expect(server.invalidated).toContain('/app/a.ts')
  })

  it('evicts its readers where Vite calls no hot update (watch only)', async () => {
    const virtual = { 'virtual:kit': 'export const a = 1\n' }
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import { a } from 'virtual:kit'\nexport const x = a\n`,
        '/app/kit.source': 'a',
      },
      resolve: (s) => (s === 'virtual:kit' ? 'virtual:kit' : null),
      virtual,
    })
    const seen: Array<string> = []
    await host.compile('/app/a.ts', [markerReader(seen)])
    virtual['virtual:kit'] = `import 'server-only'\nexport const a = 1\n`
    host.write('/app/kit.source', 'b')
    const client = fakeEnvironment('client')
    client.node('/app/kit.source').importers.add(client.node('virtual:kit'))
    await readersWatchChange(
      [client.environment],
      host.caches,
      { path: '/app/kit.source', kind: 'change' },
      () => host,
    )
    expect(client.invalidated).toContain('/app/a.ts')
    await host.compile('/app/a.ts', [markerReader(seen)])
    expect(seen).toEqual(['r:null', 'r:server-only'])
  })
  // Vite's bundled dev: no module graph tells which virtual module read the file
  it('evicts the readers of every virtual module a bundled environment read', async () => {
    const virtual = { 'virtual:kit': 'export const a = 1\n' }
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import { a } from 'virtual:kit'\nexport const x = a\n`,
        '/app/kit.source': 'a',
      },
      resolve: (s) => (s === 'virtual:kit' ? 'virtual:kit' : null),
      virtual,
    })
    const seen: Array<string> = []
    await host.compile('/app/a.ts', [markerReader(seen)])
    virtual['virtual:kit'] = `import 'server-only'\nexport const a = 1\n`
    host.write('/app/kit.source', 'b')
    const client = fakeEnvironment('client')
    await readersWatchChange(
      [{ ...client.environment, config: { isBundled: true } }],
      host.caches,
      { path: '/app/kit.source', kind: 'change' },
      () => host,
    )
    expect(client.invalidated).toContain('/app/a.ts')
    await host.compile('/app/a.ts', [markerReader(seen)])
    expect(seen).toEqual(['r:null', 'r:server-only'])
  })

  // the earlier environment's hook ran before the later one named the
  // module: its readers go at its next hook
  it("evicts an earlier environment's readers at its next hook when only a later environment's graph names the module", async () => {
    const host = new MemoryHost({
      files: {
        '/app/a.ts': `import { v } from 'virtual:v'\nexport const a = v\n`,
      },
      resolve: (s) => (s === 'virtual:v' ? 'virtual:v' : null),
      virtual: { 'virtual:v': 'export const v = 1\n' },
    })
    await host.compile('/app/a.ts', [markerReader()])
    await host.compile('/app/a.ts', [markerReader()], { env: ssr })
    const client = fakeEnvironment('client')
    const server = fakeEnvironment('ssr')
    server.node('/app/v.json').importers.add(server.node('virtual:v'))
    await hotUpdate(host, client, '/app/v.json', 1)
    await hotUpdate(host, server, '/app/v.json', 1)
    expect(server.invalidated).toContain('/app/a.ts')
    host.write('/app/other.ts', 'export {}\n')
    await hotUpdate(host, client, '/app/other.ts', 2)
    expect(client.invalidated).toContain('/app/a.ts')
  })
})

describe('a request of an older text that resumes after a newer one began', () => {
  it('leaves the newer compile its rows: an event during it compiles it again', async () => {
    const tick = () => new Promise((resolve) => setTimeout(resolve, 5))
    const gate = () => {
      let open!: () => void
      const p = new Promise<void>((resolve) => (open = resolve))
      return { p, open }
    }
    const text = (n: number) =>
      `import { v } from './dep'\nexport const a = v // T${n}\n`
    const host = new MemoryHost({
      files: { '/app/a.ts': text(0), '/app/dep.ts': 'export const v = 1\n' },
    })
    await host.compile('/app/a.ts', [markerReader()])
    // the older request's `stat` (another output's text differs) is held
    const stat = gate()
    Object.assign(host, {
      modifiedAt: async () => {
        await stat.p
        return 0
      },
    })
    const seen: Array<string> = []
    const olderReads = gate()
    const newerEnds = gate()
    const older = host.compile(
      '/app/a.ts?tsr-split=component',
      [markerReader(seen, 'older', olderReads.p)],
      { code: text(1) },
    )
    await tick()
    const newer = host.compile(
      '/app/a.ts',
      [markerReader(seen, 'newer', undefined, newerEnds.p)],
      { code: text(2) },
    )
    await tick()
    stat.open()
    await tick()
    host.write('/app/dep.ts', serverOnly)
    expect(
      await evictedBy(
        host.caches,
        { path: '/app/dep.ts', kind: 'change' },
        host,
      ),
    ).toEqual(['/app/a.ts'])
    newerEnds.open()
    await newer
    olderReads.open()
    await older
    expect(seen.filter((s) => s.startsWith('newer'))).toEqual([
      'newer:null',
      'newer:server-only',
    ])
    // the newer text's plan was published: its next request is a hit
    const again: Array<string> = []
    await host.compile('/app/a.ts', [markerReader(again)], { code: text(2) })
    expect(again).toEqual([])
  })
})
