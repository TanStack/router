import { beforeAll, describe, expect, test } from 'vitest'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import { closeAfterAll } from './file-end'
import {
  callFromClient,
  callServerFnThroughCallers,
  createStartHost,
  inPage,
  serveCase,
} from './regression-helpers'
import type { StartHost } from './start-host'
import type { ServedCase } from './regression-helpers'

// Erasure of the other environment's code, and where kept code runs; "loads" is the module graph's reach.

/** Routes whose component calls an unexported server fn on SSR, from the split chunk. */
function routeFiles(): Record<string, string> {
  const head = `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
`
  const page = (fn: string, also = '') => `function Page() {
  void ${fn}({ data: {} })${also}
  return <p data-url={${fn}.url}>page</p>
}
`
  return {
    // what the validator and the handler see, in order
    'src/notes-chain.ts': `const notes: Array<number> = []
export const note = (n: number) => {
  notes.push(n)
  return [...notes]
}
`,
    'src/routes/chain-state.tsx': `${head}import { note } from '../notes-chain'
let seen = 0
const save = createServerFn({ method: 'POST' })
  .validator(() => ({ n: ++seen }))
  .handler(({ data }) => Response.json(note(data.n)))
export const Route = createFileRoute('/chain-state')({ component: Page })
${page('save')}`,
    // how often a validator schema is built, per route
    ...Object.fromEntries(
      ['once', 'read'].map((key) => [
        `src/schema-${key}.ts`,
        `let builds = 0
export const countedSchema = () => {
  builds++
  return (data: unknown) => data
}
export const schemaBuilds = () => builds
`,
      ]),
    ),
    'src/routes/schema-once.tsx': `${head}import { countedSchema, schemaBuilds } from '../schema-once'
const schema = countedSchema()
const check = createServerFn({ method: 'POST' })
  .validator(schema)
  .handler(() => Response.json(schemaBuilds()))
export const Route = createFileRoute('/schema-once')({ component: Page })
${page('check')}`,
    // a handler-only initialiser naming a declaration the route module keeps
    ...Object.fromEntries(
      ['class', 'const', 'shared', 'kept'].map((key) => [
        `src/inits-${key}.ts`,
        `export const inits: Array<string> = []
export const track = (name: string, ..._rest: Array<unknown>) => {
  inits.push(name)
  return name
}
export const count = (name: string) => inits.filter((n) => n === name).length
`,
      ]),
    ),
    'src/routes/handler-init-class.tsx': `${head}import { count, track } from '../inits-class'
class K { static made = track('K-static'); v() { return 'k' } }
const k = (track('k-init'), new K())
const getK = createServerFn({ method: 'POST' }).handler(() => Response.json([k.v(), count('k-init')]))
function Page() { return <p data-url={getK.url}>{new K().v()}</p> }
export const Route = createFileRoute('/handler-init-class')({ component: Page })
`,
    'src/routes/handler-init-const.tsx': `${head}import { count, track } from '../inits-const'
const cfg = { v: 'k' }
track('stmt', cfg.v)
const k = (track('k-init'), [cfg])
const getK = createServerFn({ method: 'POST' }).handler(() => Response.json([k[0]!.v, count('k-init')]))
function Page() { return <p data-url={getK.url}>{cfg.v}</p> }
export const Route = createFileRoute('/handler-init-const')({ component: Page })
`,
    // the same initialiser, also read by the split component: one instance,
    // set up at load (the state it names: the shared module's, or the route
    // module's)
    'src/routes/handler-init-shared.tsx': `${head}import { count, track } from '../inits-shared'
const cfg = { v: 'k' }
const k = (track('k-init'), [cfg])
const getK = createServerFn({ method: 'POST' }).handler(() => Response.json([k[0]!.v, count('k-init')]))
function Page() { return <p data-url={getK.url}>{k[0]!.v}</p> }
export const Route = createFileRoute('/handler-init-shared')({ loader: () => cfg.v, component: Page })
`,
    'src/routes/handler-init-kept.tsx': `${head}import { count, track } from '../inits-kept'
const cfg = { v: 'k' }
track('stmt', cfg.v)
const k = (track('k-init'), [cfg])
const getK = createServerFn({ method: 'POST' }).handler(() => Response.json([k[0]!.v, count('k-init')]))
function Page() { return <p data-url={getK.url}>{k[0]!.v}</p> }
export const Route = createFileRoute('/handler-init-kept')({ component: Page })
`,
    // a helper the split component and a handler both call writes a `let`
    // the route module keeps: the handler module imports the binding, the
    // chunk copies both
    'src/routes/handler-writer-split.tsx': `${head}let state = 0
export function getState() { return state }
function bump() { state++ }
const fn = createServerFn({ method: 'POST' }).handler(() => { bump(); return Response.json(getState()) })
function Page() { bump(); return <p data-split={Route.useLoaderData()} data-url={fn.url}>page</p> }
export const Route = createFileRoute('/handler-writer-split')({
  loader: () => typeof (Route.options.component as any).preload,
  component: Page,
})
`,
    // a handler-only snapshot of state two route options read (the shared
    // module's) before the route module writes it
    'src/routes/shared-snapshot.tsx': `${head}const cfg = { url: 'before' }
const snapshot = cfg.url
cfg.url = 'after'
const getSnap = createServerFn({ method: 'POST' }).handler(() => Response.json(snapshot))
function Page() { return <p data-url={getSnap.url}>{cfg.url}</p> }
export const Route = createFileRoute('/shared-snapshot')({ loader: () => cfg.url, component: Page })
`,
    // a declaration only its own text names, next to state the component reads
    'src/routes/self-named-init.tsx': `${head}const routes: Array<string> = []
const reg: any = (routes.push('x'), { again: () => reg })
const count = createServerFn({ method: 'POST' }).handler(() => Response.json(routes.length))
function Page() { return <p data-n={routes.length} data-url={count.url}>page</p> }
export const Route = createFileRoute('/self-named-init')({ component: Page })
`,
    // a class a handler names only in a type, reading a `.server` module
    'src/class-type-db.server.ts': `;(globalThis as any).caseClassTypeDb = 'loaded'
export const db = { all: () => ['row'] }
`,
    'src/routes/class-type-in-handler.tsx': `${head}import { db } from '../class-type-db.server'
class Repo { static made = ((globalThis as any).caseClassTypeRepo = 'made'); all() { return db.all() } }
const list = createServerFn({ method: 'POST' }).handler(() => { const r: Repo | null = null; return Response.json(String(r)) })
function Page() { return <p data-loaded={Route.useLoaderData()} data-url={list.url}>page</p> }
export const Route = createFileRoute('/class-type-in-handler')({
  loader: () => [(globalThis as any).caseClassTypeRepo, (globalThis as any).caseClassTypeDb].map(String).join(','),
  component: Page,
})
`,
    // a class or enum a handler names only in a type; the loader reads what
    // it registered
    ...Object.fromEntries(
      ['class', 'enum'].map((key) => [
        `src/registry-${key}.ts`,
        `const items: Array<string> = []
export const registry = {
  add: (name: string) => (items.push(name), name),
  list: () => items.join(','),
}
`,
      ]),
    ),
    'src/routes/handler-type-class.tsx': `${head}import { registry } from '../registry-class'
class Repo { static made = registry.add('repo'); all() { return 1 } }
const list = createServerFn({ method: 'POST' }).handler(() => { const r: Repo | null = null; return Response.json(String(r)) })
function Page() { return <p data-loaded={Route.useLoaderData()} data-url={list.url}>page</p> }
export const Route = createFileRoute('/handler-type-class')({ loader: () => registry.list(), component: Page })
`,
    'src/routes/handler-type-enum.tsx': `${head}import { registry } from '../registry-enum'
enum Kind { A = registry.add('kind') as any }
const list = createServerFn({ method: 'POST' }).handler((): Kind | null => null)
function Page() { return <p data-loaded={Route.useLoaderData()} data-url={list.url}>page</p> }
export const Route = createFileRoute('/handler-type-enum')({ loader: () => registry.list(), component: Page })
`,
    // a class only <Hydrate> children name, in a type
    'src/routes/hydrate-type-class.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
class Chart { static made = ((globalThis as any).caseHydrateTypeChart = 'made'); draw() { return 'chart' } }
function Page() { return <div><Hydrate when="visible"><p>{((c: Chart | null) => String(c))(null)}</p></Hydrate></div> }
export const Route = createFileRoute('/hydrate-type-class')({ component: Page })
`,
    // a <Hydrate> boundary inside a route option the client deletes
    'src/hydrate-heavy.server.tsx': `export const Heavy = () => <b>heavy</b>\n`,
    'src/hydrate-render.server.ts': `export const render = (_: unknown) => 'rendered'\n`,
    ...Object.fromEntries(
      [
        [
          'server',
          '',
          `server: { handlers: { GET: async () => new Response(render(<Hydrate><Heavy /></Hydrate>)) } },`,
        ],
        [
          'headers',
          `const title = 'MARK_HEADERS_TITLE'\nfunction Mail() { return <h1>{title}</h1> }\n`,
          `headers: () => ({ 'x-preview': render(<Hydrate><Mail /><Heavy /></Hydrate>) }),`,
        ],
      ].map(([key, decls, option]) => [
        `src/routes/hydrate-in-${key}.tsx`,
        `import { createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { Heavy } from '../hydrate-heavy.server'
import { render } from '../hydrate-render.server'
${decls}function Page() { return <p>page</p> }
export const Route = createFileRoute('/hydrate-in-${key}')({
  ${option}
  component: Page,
})
`,
      ]),
    ),
    // a server fn created in an object (hoisted: a unit the compiler
    // generates) that only the split component reads
    'src/routes/hoisted-in-object.tsx': `${head}const fns = { a: createServerFn({ method: 'POST' }).handler(() => Response.json('MARK_HOISTED')) }
function Page() { return <p data-url={fns.a.url}>page</p> }
export const Route = createFileRoute('/hoisted-in-object')({ component: Page })
`,
    'src/routes/schema-read.tsx': `${head}import { countedSchema, schemaBuilds } from '../schema-read'
const schema = countedSchema()
const check = createServerFn({ method: 'POST' })
  .validator(schema)
  .handler(() => Response.json(schemaBuilds()))
export const Route = createFileRoute('/schema-read')({ component: Page })
${page('check', '\n  schema({})')}`,
  }
}

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost({ files: routeFiles() }))
}, 60_000)

const serverFn = `import { createServerFn } from '@tanstack/react-start'\n`

/** `./calls` records each call, in order, in the realm it runs in (`calls`). */
const callsFile = {
  'calls.ts': `export const calls: Array<string> = []
export const connect = (name: string, read?: () => unknown) => {
  calls.push(name)
  return { name, read, q: () => name }
}
`,
}

async function clientCalls(served: ServedCase) {
  return inPage<Array<string>>(
    served,
    `await load('module.tsx')
return [...(await load('calls.ts')).calls]`,
  )
}

/** What `./calls` recorded on the server so far. */
async function serverCalls(served: ServedCase) {
  return [...((await served.ssr('calls.ts')).calls as Array<string>)]
}

/** A `.server` module the client must not load. */
const dbServer = (name = 'db.server.ts') => ({
  [name]: `export const db = { a: 1, ready: true, list: ['x'], q: () => 'db', users: () => ['u'], ping: () => {}, warm: () => {} }
export const connect = () => db
`,
})

/** A module recording in `./calls` that it ran. */
const recorded = (
  name: string,
  exports = `export const db = { q: () => 'db', reset: () => {} }`,
) => ({
  [`${name}.ts`]: `import { calls } from './calls'
calls.push(${JSON.stringify(name)})
${exports}
`,
})

test.for([
  {
    name: 'a cycle through an effectful const goes from the client; the server runs it once',
    code: `const pool = connect('pool', () => getPool())
function getPool() { return pool }
export const fn = createServerFn().handler(async () => getPool().name)`,
    client: [],
    result: 'pool',
    server: ['pool'],
  },
  {
    name: 'an effectful initialiser an export reads too stays on the client and runs once',
    code: `const db = connect('db')
export const fn = createServerFn().handler(async () => db.q())
export const g = () => db.q()`,
    client: ['db'],
    result: 'db',
  },
  {
    name: 'statements on a binding only the handler reads stay and run in both environments',
    code: `const db = connect('db')
if (db.name) { connect('if') }
try { connect('try') } catch {}
for (const x of [db.name]) { connect('for:' + x) }
void db
;(() => connect('iife:' + db.name))()
export const fn = createServerFn().handler(async () => db.q())`,
    client: ['db', 'if', 'try', 'for:db', 'iife:db'],
    result: 'db',
  },
])('$name', async ({ code, client, result, server = client }) => {
  const served = await serveCase(host, {
    ...callsFile,
    'module.tsx': `${serverFn}import { connect } from './calls'\n${code}`,
  })
  expect(await clientCalls(served)).toEqual(client)
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe(result)
  // each once on the server, in any order
  expect((await serverCalls(served)).sort()).toEqual([...server].sort())
})

test('an effectful initialiser only the handler reads leaves the client with its import', async () => {
  const served = await serveCase(host, {
    ...callsFile,
    'module.tsx': `${serverFn}import { connect } from './calls'
const db = connect('db')
export const fn = createServerFn().handler(async () => db.q())`,
  })
  expectNotLoaded(await served.loads(), ['./calls'])
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('db')
  expect(await serverCalls(served)).toEqual(['db'])
})

test('imports the handler reads leave the client; a bare and a never-read import stay', async () => {
  const served = await serveCase(host, {
    'a.server.ts': `export const named = 'a'`,
    'b.server.ts': `export default 'b'`,
    'c.server.ts': `export const x = 'c'`,
    'polyfill.ts': `;(globalThis as any).caseParityPolyfill = true`,
    'never.server.ts': `export const never = 'never'`,
    'module.tsx': `${serverFn}import { named } from './a.server'
import def from './b.server'
import * as ns from './c.server'
import './polyfill'
import { never } from './never.server'
export const fn = createServerFn().handler(async () => [named, def, ns.x])`,
  })
  const loads = await served.loads()
  expectNotLoaded(loads, ['./a.server', './b.server', './c.server'])
  expect(loads).toContain('./polyfill')
  expect(loads).toContain('./never.server')
  expect(await callServerFnThroughCallers(served, 'module.fn')).toEqual([
    'a',
    'b',
    'c',
  ])
})

test('a binding the handler reads and `export { }` names stays on the client', async () => {
  const served = await serveCase(host, {
    ...callsFile,
    'module.tsx': `${serverFn}import { connect } from './calls'
const db = connect('db')
export const fn = createServerFn().handler(async () => db.q())
export { db }`,
  })
  expect(
    await inPage(served, `return (await load('module.tsx')).db.name`),
  ).toBe('db')
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('db')
})

test('an exported function writing the container the handler reads works on the server', async () => {
  const served = await serveCase(host, {
    'module.tsx': `${serverFn}const cache = new Map<string, number>()
export function remember(k: string, v: number) { cache.set(k, v) }
export const size = createServerFn().handler(async () => cache.size)`,
  })
  const module = await served.ssr()
  module.remember('a', 1)
  expect(await callFromClient(served, 'module.size')).toBe(1)
  expect(
    await inPage(
      served,
      `const m = await load('module.tsx')
m.remember('k', 2)
return typeof m.remember`,
    ),
  ).toBe('function')
})

test('a `let` the handler assigns and an export reads is one binding on the server', async () => {
  const served = await serveCase(host, {
    ...dbServer('load.server.ts'),
    'module.tsx': `${serverFn}import { db } from './load.server'
let cache: unknown
export const fill = createServerFn().handler(async () => { cache = db.q(); return 'filled' })
export const peek = () => cache`,
  })
  expect(
    await inPage(served, `return (await load('module.tsx')).peek() ?? null`),
  ).toBe(null)
  expectNotLoaded(await served.loads(), ['./load.server'])
  expect(await callFromClient(served, 'module.fill')).toBe('filled')
  expect((await served.ssr()).peek()).toBe('db')
})

test('a const the handler reads, and kept code only by `typeof`, leaves the client', async () => {
  const served = await serveCase(host, {
    ...dbServer(),
    'module.tsx': `${serverFn}import { connect } from './db.server'
const db = connect()
export type DbType = typeof db
export function describe(x: typeof db) { return String(x.a) }
export const fn = createServerFn().handler(async () => db.q())`,
  })
  expectNotLoaded(await served.loads(), ['./db.server'])
  expect(
    await inPage(
      served,
      `return (await load('module.tsx')).describe({ a: 2 })`,
    ),
  ).toBe('2')
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('db')
})

test('a class the handler constructs and kept code names only in a type predicate leaves the client', async () => {
  const served = await serveCase(host, {
    'model.server.ts': `export class Model { name = 'model' }`,
    'module.tsx': `${serverFn}import { Model } from './model.server'
export const fn = createServerFn().handler(async () => new Model().name)
export function is(x: unknown): x is Model { return x !== null }`,
  })
  expectNotLoaded(await served.loads(), ['./model.server'])
  expect(await inPage(served, `return (await load('module.tsx')).is(1)`)).toBe(
    true,
  )
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('model')
})

// the class's static initialiser calls the function: erasing one without the
// other throws at load
test('a class in a cycle only the handler reads leaves the client whole', async () => {
  const served = await serveCase(host, {
    'module.tsx': `${serverFn}class A { static y = b() }
function b() { return () => A }
export const fn = createServerFn().handler(async () => typeof b())`,
  })
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('function')
})

test('an enum kept code reads and an exported enum stay on the client', async () => {
  const served = await serveCase(host, {
    ...dbServer(),
    'module.tsx': `${serverFn}import { db } from './db.server'
enum Mode { Fast, Slow }
export enum Kind { A = 1 }
export const fn = createServerFn().handler(async () => [Mode.Fast, Kind.A, db.a])
export const mode = () => Mode.Slow`,
  })
  expect(
    await inPage(
      served,
      `const m = await load('module.tsx')
return [m.mode(), m.Kind.A]`,
    ),
  ).toEqual([1, 1])
  expectNotLoaded(await served.loads(), ['./db.server'])
  expect(await callServerFnThroughCallers(served, 'module.fn')).toEqual([
    0, 1, 1,
  ])
})

test('merged declarations and a const enum only the handler reads leave the client', async () => {
  const served = await serveCase(host, {
    ...dbServer(),
    'module.tsx': `${serverFn}import { db } from './db.server'
function tool() { return db.a }
namespace tool { export const version = 1 }
enum E { A }
namespace E { export const f = () => db.a + 1 }
const enum Flag { On = 1, Off = 0 }
export const fn = createServerFn().handler(async () => [tool(), tool.version, E.f(), Flag.On])`,
  })
  expectNotLoaded(await served.loads(), ['./db.server'])
  expect(await callServerFnThroughCallers(served, 'module.fn')).toEqual([
    1, 1, 2, 1,
  ])
})

test('a function local only erased code names in a type leaves the client with its import', async () => {
  const served = await serveCase(host, {
    ...dbServer(),
    'module.tsx': `import { createServerOnlyFn } from '@tanstack/react-start'
import { connect } from './db.server'
export function make() {
  const db = connect()
  return createServerOnlyFn(() => { const c: typeof db | null = null; return c ?? 'none' })
}`,
  })
  expectNotLoaded(await served.loads(), ['./db.server'])
  expect(
    await inPage(served, `return typeof (await load('module.tsx')).make()`),
  ).toBe('function')
  expect((await served.ssr()).make()()).toBe('none')
})

test('a handler that is a createServerOnlyFn call runs on the server when the client calls it', async () => {
  const served = await serveCase(host, {
    ...dbServer(),
    'module.tsx': `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { db } from './db.server'
export const q = createServerFn().handler(createServerOnlyFn(async () => db.q()))`,
  })
  expectNotLoaded(await served.loads(), ['./db.server'])
  expect(await callServerFnThroughCallers(served, 'module.q')).toBe('db')
})

// What a statement names stays in the module with it and runs when the module
// loads; a declaration goes where removed text alone used it.
describe('handlers on the one placement', () => {
  const clearsCache = {
    ...callsFile,
    ...recorded('db.server'),
    'module.tsx': `${serverFn}import { db } from './db.server'
let cache: Map<string, number> | null = null
function clear() { cache = null; db.reset() }
export function getCache() { return (cache ??= new Map()) }
export const reset = createServerFn().handler(async () => { clear(); return 'reset' })`,
  }

  test('client: a function only the handler calls leaves the client although it assigns a kept `let`', async () => {
    const served = await serveCase(host, clearsCache)
    expectNotLoaded(await served.loads(), ['./db.server'])
    expect(
      await inPage(served, `return (await load('module.tsx')).getCache().size`),
    ).toBe(0)
  })

  test('server: that handler stays in place and clears the one `cache` the export reads', async () => {
    const served = await serveCase(host, clearsCache)
    expect(await serverCalls(served)).toEqual(['db.server'])
    const module = await served.ssr()
    const before = module.getCache()
    expect(await callFromClient(served, 'module.reset')).toBe('reset')
    expect(module.getCache()).not.toBe(before)
  })

  test.for([
    {
      name: 'a container a statement fills stays in the module and is filled at load, once',
      code: `import { connect } from './calls'
const table = new Map<string, unknown>()
table.set('a', connect('a'))
table.set('b', connect('b'))
export const fn = createServerFn().handler(async ({ data }: { data: string }) => (table.get(data) as any).name)`,
      data: 'b',
      ran: ['a', 'b'],
      result: 'b',
    },
    {
      name: 'statements on a binding only the handler reads run at load on the server, in source order',
      code: `import { connect } from './calls'
const db = connect('db')
if (db.name) { connect('if') }
try { connect('try') } catch {}
export const fn = createServerFn().handler(async () => db.q())`,
      ran: ['db', 'if', 'try'],
      result: 'db',
    },
    {
      name: 'a `let` a top-level statement assigns stays with the statement, which runs at load',
      code: `import { connect } from './calls'
let db: ReturnType<typeof connect>
db = connect('db')
export const fn = createServerFn().handler(async () => db.q())`,
      ran: ['db'],
      result: 'db',
    },
    {
      name: 'a helper code never used reads stays in the module, with its import',
      files: recorded('db.server'),
      code: `import { db } from './db.server'
function helper() { return db.q() }
function Unused() { return helper() }
export const fn = createServerFn().handler(async () => helper())`,
      ran: ['db.server'],
      result: 'db',
    },
    {
      name: 'a class import the handler uses only as a type does not load on the server',
      files: recorded('client.server'),
      code: `import { db } from './client.server'
export const fn = createServerFn().handler(async () => { const c: typeof db | null = null; return c ?? 'none' })`,
      ran: [],
      result: 'none',
    },
  ])('$name', async ({ files, code, data, ran, result }) => {
    const served = await serveCase(host, {
      ...callsFile,
      ...files,
      'module.tsx': `${serverFn}${code}`,
    })
    expect(await serverCalls(served)).toEqual(ran)
    expect(await callServerFnThroughCallers(served, 'module.fn', data)).toBe(
      result,
    )
    expect(await serverCalls(served)).toEqual(ran)
  })
})

// A value only type positions name (type-only exports, annotations, a local
// alias) goes, with what it reads, in both environments.
describe('a value only a type-only export reads', () => {
  const users = recorded(
    'schema.server',
    `export const users = { table: 'users' }`,
  )
  const schemaFiles = {
    ...callsFile,
    ...users,
    'make.ts': `import { calls } from './calls'
export const makeSchema = (x: unknown) => {
  calls.push('makeSchema')
  return { x }
}
`,
  }
  const head = `${serverFn}import { users } from './schema.server'
import { makeSchema } from './make'
const UserSchema = makeSchema(users)
`
  const handler = `export const getUser = createServerFn().handler(async () => 1)\n`

  test.each([
    ['`export type X = typeof v`', 'export type User = typeof UserSchema'],
    [
      'an exported interface',
      'export interface User { schema: typeof UserSchema }',
    ],
    ['`export type { v }`', 'export type { UserSchema }'],
    [
      '`export { type v }`',
      'const version = 1\nexport { version, type UserSchema }',
    ],
  ])(
    '%s: the value goes with its imports, client and server',
    async (_name, typeExport) => {
      const served = await serveCase(host, {
        ...schemaFiles,
        'module.tsx': `${head}${typeExport}\n${handler}`,
      })
      expectNotLoaded(await served.loads(), ['./schema.server', './make'])
      expectNotLoaded(await served.serverLoads(), ['./schema.server', './make'])
      expect(await callServerFnThroughCallers(served, 'module.getUser')).toBe(1)
    },
  )

  test('a function only an exported type reads goes with its import', async () => {
    const served = await serveCase(host, {
      ...dbServer(),
      'module.tsx': `${serverFn}import { db } from './db.server'
function Unused() { return db.q() }
export type U = ReturnType<typeof Unused>
${handler}`,
    })
    expectNotLoaded(await served.loads(), ['./db.server'])
    expectNotLoaded(await served.serverLoads(), ['./db.server'])
  })

  test("a value only a running function's annotation names leaves", async () => {
    const served = await serveCase(host, {
      ...schemaFiles,
      'module.tsx': `${head}type User = typeof UserSchema
export function show(u: User) { return String(u) }
${handler}`,
    })
    expect(await clientCalls(served)).toEqual([])
    expect(await serverCalls(served)).toEqual([])
  })

  test('an import a parameter annotation names stays, a class used only as a type leaves', async () => {
    const served = await serveCase(host, {
      ...callsFile,
      ...users,
      ...recorded('base.server', 'export class Base {}'),
      'module.tsx': `${serverFn}import { users } from './schema.server'
import { Base } from './base.server'
class Repo extends Base {}
export function show(u: typeof users, r: Repo) { return String(u) + String(r) }
${handler}`,
    })
    expect(await clientCalls(served)).toEqual(['schema.server'])
  })
})

test('a handler reads the value its module read at load before a write through a local name', async () => {
  const served = await serveCase(host, {
    'module.tsx': `${serverFn}const cfg = { url: 'a' }
const snapshot = cfg.url
function set(o: { url: string }) { o.url = 'b' }
set(cfg)
export const getCfg = () => cfg.url
export const viaParam = createServerFn().handler(async () => snapshot + '/' + cfg.url)
const cfgs = [{ url: 'a' }]
const first = cfgs[0]!.url
for (const c of cfgs) { c.url = 'b' }
export const count = () => cfgs.length
export const viaForOf = createServerFn().handler(async () => first + '/' + cfgs[0]!.url)`,
  })
  expect(await callServerFnThroughCallers(served, 'module.viaParam')).toBe(
    'a/b',
  )
  expect(await callServerFnThroughCallers(served, 'module.viaForOf')).toBe(
    'a/b',
  )
  const ssr = await served.ssr()
  expect([ssr.getCfg(), ssr.count()]).toEqual(['b', 1])
})

// A declaration only handlers reach is evaluated at the first call, unless
// evaluating it reads, by name and transitively, something the module keeps:
// then it runs at load, as in the source. A declaration that is exactly a
// function evaluates nothing and stays lazy. A handler assigning a binding the
// module keeps assigns the module's binding.
describe('handler-only declarations and handler writes', () => {
  const wrapServer = recorded(
    'wrap.server',
    'export const wrap = (value: unknown) => () => value',
  )

  test('a handler-only declaration reading kept state through a function runs at load', async () => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}const cfg = { url: 'a' }
function read() { return cfg.url }
const snap = read()
function set(o: { url: string }) { o.url = 'b' }
set(cfg)
export const f = createServerFn().handler(async () => snap + '/' + cfg.url)`,
    })
    expect(await callServerFnThroughCallers(served, 'module.f')).toBe('a/b')
  })

  test('a pinned declaration runs at load with the module it imports', async () => {
    const served = await serveCase(host, {
      ...callsFile,
      ...wrapServer,
      'module.tsx': `${serverFn}import { wrap } from './wrap.server'
const cfg = { url: 'a' }
const fetcher = wrap(cfg.url)
function set(o: { url: string }) { o.url = 'b' }
set(cfg)
export const f = createServerFn().handler(async () => fetcher() + '/' + cfg.url)`,
    })
    expect(await serverCalls(served)).toEqual(['wrap.server'])
    expect(await callServerFnThroughCallers(served, 'module.f')).toBe('a/b')
    expect(await serverCalls(served)).toEqual(['wrap.server'])
  })

  test('a handler-only function reading kept state stays lazy and reads the current value', async () => {
    const served = await serveCase(host, {
      ...callsFile,
      ...wrapServer,
      'module.tsx': `${serverFn}import { wrap } from './wrap.server'
const cfg = { url: 'a' }
const read = () => wrap(cfg.url)()
function set(o: { url: string }) { o.url = 'b' }
set(cfg)
export const f = createServerFn().handler(async () => read())`,
    })
    expect(await serverCalls(served)).toEqual([])
    expect(await callServerFnThroughCallers(served, 'module.f')).toBe('b')
    expect(await serverCalls(served)).toEqual(['wrap.server'])
  })

  test('a handler-only function in parentheses or a type assertion stays lazy', async () => {
    const served = await serveCase(host, {
      ...callsFile,
      ...wrapServer,
      'module.tsx': `${serverFn}import { wrap } from './wrap.server'
const cfg = { url: 'a' }
const read = (() => wrap(cfg.url)())
const readTyped = (() => wrap(cfg.url)()) satisfies () => unknown
function set(o: { url: string }) { o.url = 'b' }
set(cfg)
export const f = createServerFn().handler(async () => read())
export const g = createServerFn().handler(async () => readTyped())`,
    })
    expect(await serverCalls(served)).toEqual([])
    expect(await callServerFnThroughCallers(served, 'module.f')).toBe('b')
    expect(await callServerFnThroughCallers(served, 'module.g')).toBe('b')
  })

  test('a value read at load from a container later filled by server code', async () => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}const cache = new Map<string, number>()
const initialSize = cache.size
export const fill = () => { cache.set('k', 1); return cache.size }
export const f = createServerFn().handler(async () => initialSize + '/' + cache.size)`,
    })
    expect((await served.ssr()).fill()).toBe(1)
    expect(await callFromClient(served, 'module.f')).toBe('0/1')
  })

  test('a handler assigning kept state is what the module reads', async () => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}let count = 0
export const getCount = () => count
export const inc = createServerFn().handler(async () => ++count)`,
    })
    expect(await callFromClient(served, 'module.inc')).toBe(1)
    expect(await callFromClient(served, 'module.inc')).toBe(2)
    expect((await served.ssr()).getCount()).toBe(2)
  })

  test('a class and a container the handler shares with SSR code are one', async () => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}export class Session { constructor(public id: string) {} }
const store = new Map<string, number>()
export const remember = () => store.set('k', 1).size
export const make = createServerFn().handler(async () => new Session('a'))
export const size = createServerFn().handler(async () => store.size)`,
    })
    const module = await served.ssr()
    module.remember()
    const session = await served.inRequest(() => module.make({}))
    expect(session instanceof module.Session).toBe(true)
    expect(await callFromClient(served, 'module.size')).toBe(1)
  })
})

describe('the handler module reads the state its module set up at load', () => {
  test.each([
    {
      name: 'a function the module calls at load writes the state',
      code: `const cfg = { url: 'a' }
function init() { cfg.url = 'b' }
init()
export const getCfg = () => cfg.url
export const f = createServerFn().handler(async () => cfg.url)`,
      expected: 'b',
    },
    {
      name: 'a registry filled through a helper',
      code: `const registry = new Map<string, number>()
function register(k: string, v: number) { registry.set(k, v) }
register('a', 1)
register('b', 2)
export const f = createServerFn().handler(async () => [registry.get('a'), registry.size])`,
      expected: [1, 2],
    },
    {
      name: 'a write through an alias',
      code: `const cfg = { url: 'a', n: 0 }
const alias = cfg
alias.url = 'b'
export const f = createServerFn().handler(async () => cfg.url)`,
      expected: 'b',
    },
    {
      name: 'a class static block',
      code: `const routes: Array<string> = []
class Boot { static { routes.push('boot') } }
export const f = createServerFn().handler(async () => routes.length)`,
      expected: 1,
    },
    {
      name: 'a class static block whose class only an export reads',
      code: `const routes: Array<string> = []
class Boot { static { routes.push('boot') } }
export const boot = Boot
export const f = createServerFn().handler(async () => routes.length)`,
      expected: 1,
    },
    {
      name: 'a never-read declaration',
      code: `const registry = new Map<string, number>()
const _boot = registry.set('a', 1)
export const f = createServerFn().handler(async () => registry.get('a'))`,
      expected: 1,
    },
    {
      name: 'a declaration only an export reads, filling the state',
      code: `const registry = new Map<string, number>()
const filled = registry.set('a', 1)
export const g = () => filled
export const f = createServerFn().handler(async () => registry.get('a'))`,
      expected: 1,
    },
    {
      name: 'an exported initialiser writing the state the handler reads',
      code: `const cfg = { url: 'a' }
const boot = (o: { url: string }) => { o.url = 'b'; return true }
export const ready = boot(cfg)
export const f = createServerFn().handler(async () => cfg.url)`,
      expected: 'b',
    },
    {
      name: 'a handler assigning a var a top-level statement declares',
      code: `if (typeof window === 'undefined') { var conn: unknown = 'loaded' }
export const f = createServerFn().handler(async () => { conn = 'reset'; return conn })`,
      expected: 'reset',
    },
  ])('$name', async ({ code, expected }) => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}${code}`,
    })
    expect(await callServerFnThroughCallers(served, 'module.f')).toEqual(
      expected,
    )
  })

  test('a statement declaring a name the handler module imports runs once', async () => {
    const served = await serveCase(host, {
      ...callsFile,
      'module.tsx': `${serverFn}import { connect } from './calls'
const cfg = { url: 'a' }
const opts = { cfg }
if (opts) { var conn = connect('conn') }
export const getCfg = () => cfg.url
export const f = createServerFn().handler(async () => [typeof conn, cfg.url])`,
    })
    expect(await callServerFnThroughCallers(served, 'module.f')).toEqual([
      'object',
      'a',
    ])
    expect(await serverCalls(served)).toEqual(['conn'])
  })

  test('load-time code that reaches nothing the handler copies runs once', async () => {
    const served = await serveCase(host, {
      ...callsFile,
      'module.tsx': `${serverFn}import { connect } from './calls'
const cfg = { url: 'a' }
const other = { n: 0 }
function bumpOther() { other.n++; connect('bumpOther') }
bumpOther()
export const getCfg = () => cfg.url
export const getOther = () => other.n
export const f = createServerFn().handler(async () => cfg.url)`,
    })
    expect(await callServerFnThroughCallers(served, 'module.f')).toBe('a')
    expect(await serverCalls(served)).toEqual(['bumpOther'])
  })
})

// A split route chunk's copy of a server fn is a caller of the one instance
// that HTTP calls reach.
describe('a server fn has one instance on the server', () => {
  /** Runs `source` on a host page and gives its result. */
  async function hostRun(source: string, options?: { fresh?: boolean }) {
    const run = await host.run<unknown>(source, options)
    expect(run.errors).toEqual([])
    return run.result
  }

  /** SSR-renders `route`, then calls its server fn `calls` times over HTTP; the last call's result. */
  function renderThenCall(route: string, calls: number) {
    return hostRun(`(async () => {
  const html = await (await fetch(${JSON.stringify(route)})).text()
  const url = /data-url="([^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, '&')
  if (!url) {
    throw new Error('no server fn url in ' + html.slice(0, 300))
  }
  let last
  for (let i = 0; i < ${calls}; i++) {
    const response = await fetch(url, { method: 'POST', body: new FormData() })
    last = await response.json()
  }
  return last
})()`)
  }

  /** The `data-<attr>` attribute of a route's server render. */
  function serverAttr(route: string, attr: string) {
    return hostRun(`(async () => {
  const html = await (await fetch(${JSON.stringify(route)})).text()
  return /data-${attr}="([^"]*)"/.exec(html)?.[1] ?? html.slice(0, 300)
})()`)
  }

  test('a route chunk calls the instance HTTP calls reach: chain state is shared', async () => {
    expect(await renderThenCall('/chain-state', 2)).toEqual([1, 2, 3])
  })

  test('a validator schema only the server fn reads is built once', async () => {
    expect(await renderThenCall('/schema-once', 1)).toBe(1)
  })

  test('a schema the component also reads is copied into the chunk, as on main', async () => {
    expect(await renderThenCall('/schema-read', 1)).toBe(2)
  })

  test('a server fn created in an object that only the split component reads answers from the page and from the client chunk', async () => {
    expect(await renderThenCall('/hoisted-in-object', 1)).toBe('MARK_HOISTED')
    expect(
      await hostRun(`(async () => {
  const route = await import('/src/routes/hoisted-in-object.tsx')
  const Page = (await route.Route.options.component.preload?.())?.default ?? route.Route.options.component
  return typeof Page
})()`),
    ).toBe('function')
  })

  test('a declaration only its own text names is copied with the state it fills, on the server', async () => {
    expect(await serverAttr('/self-named-init', 'n')).toBe('1')
  })

  test('a class a handler names only in a type leaves the client with its server-only import', async () => {
    expect(
      await hostRun(`(async () => {
  const route = await import('/src/routes/class-type-in-handler.tsx')
  await route.Route.options.component.preload?.()
  return [String(globalThis.caseClassTypeRepo), String(globalThis.caseClassTypeDb)]
})()`),
    ).toEqual(['undefined', 'undefined'])
  })

  test('a class a handler names only in a type runs at route load on the server, with its server-only import', async () => {
    expect(await serverAttr('/class-type-in-handler', 'loaded')).toBe(
      'made,loaded',
    )
  })

  test.each([
    ['a class', 'class', 'repo'],
    ['an enum', 'enum', 'kind'],
  ])(
    '%s a handler names only in a type runs at route load on the server',
    async (_name, key, registered) => {
      expect(await serverAttr(`/handler-type-${key}`, 'loaded')).toBe(
        registered,
      )
    },
  )

  test.each(['server', 'headers'])(
    'a <Hydrate> boundary inside the %s option the client deletes loads nothing of the option',
    async (key) => {
      expect(
        await hostRun(
          `(async () => {
  const route = await import('/src/routes/hydrate-in-${key}.tsx')
  await route.Route.options.component.preload?.()
  return performance
    .getEntriesByType('resource')
    .map((entry) => new URL(entry.name).pathname)
    .filter((path) => /hydrate-(heavy|render)/.test(path))
})()`,
          // a new document: a reused one's resource timeline holds earlier runs and fills up
          { fresh: true },
        ),
      ).toEqual([])
    },
  )

  test('a class only <Hydrate> children name in a type runs when the client route module loads', async () => {
    expect(
      await hostRun(`(async () => {
  await import('/src/routes/hydrate-type-class.tsx')
  return String(globalThis.caseHydrateTypeChart)
})()`),
    ).toBe('made')
  })

  test.each(['class', 'const'])(
    'a handler-only initialiser naming a %s the component reads runs once on the server',
    async (key) => {
      expect(await renderThenCall(`/handler-init-${key}`, 1)).toEqual(['k', 1])
    },
  )

  test.each(['shared', 'kept'])(
    'a handler-only initialiser naming %s state, also read by the split component, runs once on the server',
    async (key) => {
      expect(await renderThenCall(`/handler-init-${key}`, 1)).toEqual(['k', 1])
    },
  )

  test("a handler module's write to a binding it imports does not keep a chunk calling the same helper from splitting", async () => {
    expect(await serverAttr('/handler-writer-split', 'split')).toBe('function')
    expect(await renderThenCall('/handler-writer-split', 2)).toBe(2)
  })

  test('a handler-only declaration reading state the route options share runs at load', async () => {
    expect(await renderThenCall('/shared-snapshot', 1)).toBe('before')
  })

  test('a handler calling a sibling server fn calls its one instance', async () => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}let seen = 0
export const b = createServerFn()
  .validator(() => ({ n: ++seen }))
  .handler(({ data }) => data.n)
export const a = createServerFn().handler(() => b({ data: {} }))`,
    })
    const results = []
    for (const fn of ['module.b', 'module.a', 'module.b', 'module.a']) {
      results.push(await callFromClient(served, fn))
    }
    expect(results).toEqual([1, 2, 3, 4])
  })

  test('a handler reads state its validator writes', async () => {
    const served = await serveCase(host, {
      'module.tsx': `${serverFn}let calls = 0
export const fn = createServerFn()
  .validator((data: unknown) => {
    calls++
    return data
  })
  .handler(() => calls)`,
    })
    expect([
      await callFromClient(served, 'module.fn'),
      await callFromClient(served, 'module.fn'),
    ]).toEqual([1, 2])
  })
})
