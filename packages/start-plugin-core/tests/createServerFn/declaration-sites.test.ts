/** SPEC J4.6: where a `createServerFn` can be written (positions themselves: load-positions.test.ts). */
import { beforeAll, describe, expect, test } from 'vitest'
import { expectNotLoaded } from '@tanstack/compiler-test-utils/importers'
import { closeAfterAll } from '../file-end'
import {
  callFromClient,
  callOnServer,
  callServerFnThroughCallers,
  compileError,
  createStartHost,
  expectCompileError,
  inPage,
  serveCase,
  serverFnUrls,
} from '../regression-helpers'
import { placementModule } from './placements'
import type { StartHost } from '../start-host'
import type { PlacementHead } from './placements'

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost())
}, 60_000)

const head = `import { createServerFn } from '@tanstack/react-start'\n`
const top = `export const top = createServerFn().handler(async () => 'top')\n`
const inFunction = `export function make() {
  const fn = createServerFn().handler(async () => 'nested')
  return fn
}`
const inSwitchCase = `export function pick(kind: string) {
  switch (kind) {
    case 'a':
      const fn = createServerFn().handler(async () => 'nested')
      return fn
  }
}`

const dbFiles = {
  'db.server.ts': `export const db = { inner: () => 'inner', top: () => 'top' }\n`,
}

// rejected clearly or a working module; an adjacent top-level server fn still runs
test.each([
  {
    name: 'a function',
    code: inFunction,
  },
  {
    name: 'a switch case inside a function',
    code: inSwitchCase,
  },
  {
    name: 'a function next to a top-level one',
    code: `${top}${inFunction}`,
    hasTop: true,
  },
  {
    name: 'a switch case next to a top-level one',
    code: `${top}${inSwitchCase}`,
    hasTop: true,
  },
])(
  'a server fn declared in $name compiles to valid modules or is rejected',
  async ({ code, hasTop }) => {
    const source = `${head}${code}`
    const startCase = await host.case({ 'module.tsx': source })
    for (const environment of ['client', 'ssr'] as const) {
      const failure = await compileError(startCase, environment)
      if (failure !== undefined) {
        expectCompileError(failure, {
          source,
          at: undefined,
        })
        continue
      }
      if (environment === 'client') {
        const run = await startCase.client('return true')
        expect(run.errors, 'client page errors').toEqual([])
        if (hasTop) {
          expect(await callFromClient(startCase, 'module.top')).toBe('top')
        }
      } else {
        await startCase.ssr()
        if (hasTop) {
          expect(await callOnServer(startCase, 'module.top')).toBe('top')
        }
      }
    }
  },
)

test.each<PlacementHead>(['createServerFn alone', 'another Start factory'])(
  'with %s imported, a server fn wrapped in two calls works like an unwrapped one',
  async (importHead) => {
    const served = await serveCase(host, {
      'module.tsx': placementModule(
        importHead,
        `const wrap = <T,>(fn: T) => fn
export const fn = wrap(wrap(createServerFn().handler(async () => db.inner() ?? 'MARK_INNER_HANDLER')))`,
      ),
      ...dbFiles,
    })
    expectNotLoaded(await served.loads(), ['./db.server'])
    expect(served.code.client).not.toContain('MARK_INNER_HANDLER')
    expect(served.code.client).not.toContain('db.inner()')
    expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('inner')
  },
)

// SPEC J4.6: a nested server fn reading a binding of its function is a compile error at the binding
describe('a nested server fn capturing a binding of its function', () => {
  test.each([
    {
      name: 'a parameter in the handler',
      code: `export function make(id: string) {
  const fn = createServerFn().handler(async () => db.inner(id))
  return fn
}`,
      at: 'id))',
    },
    {
      name: 'a local const in the handler',
      code: `export function make() {
  const scope = 'a'
  const fn = createServerFn().handler(async () => db.inner(scope))
  return fn
}`,
      at: 'scope))',
    },
    {
      name: 'a hook result in the handler',
      code: `export function Comp() {
  const [count] = useState(1)
  const fn = createServerFn().handler(async () => db.inner(String(count)))
  return fn
}`,
      at: 'count)))',
    },
    {
      name: 'a parameter in the options',
      code: `export function make(method: 'GET' | 'POST') {
  const fn = createServerFn({ method }).handler(async () => db.inner('a'))
  return fn
}`,
      at: 'method }',
    },
  ])(
    'is a compile error at the capture in every environment: $name',
    async ({ code, at }) => {
      const source = `${head}import { useState } from 'react'\nimport { db } from './db.server'\n${code}`
      const startCase = await host.case({ 'module.tsx': source, ...dbFiles })
      for (const environment of ['client', 'ssr'] as const) {
        const failure = await compileError(startCase, environment)
        expect(failure, `${environment} serves the module`).toBeDefined()
        expectCompileError(failure, { source, at, column: true })
      }
    },
  )
})

// SPEC §8, G5: `.validator()` without a validator (TS2554) only has to fail
test('rejects a validator call without a validator', async () => {
  const source = `import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
export const fn = createServerFn().validator().handler(async () => 1)`
  const startCase = await host.case({ 'module.tsx': source })
  for (const environment of ['client', 'ssr'] as const) {
    expectCompileError(await compileError(startCase, environment), {
      source,
      at: undefined,
    })
  }
})

test.each([
  {
    name: 'a type argument',
    handler: `.handler<string>(() => 'SERVER_SECRET')`,
  },
  {
    name: 'a Promise type argument',
    handler: `.handler<Promise<{ secret: string }>>(async () => ({ secret: 'SERVER_SECRET' }))`,
  },
])('extracts a server fn whose handler has $name', async ({ handler }) => {
  const served = await serveCase(host, {
    'module.tsx': `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn({ method: 'GET' })${handler}`,
  })
  expect(await serverFnUrls(served)).toHaveLength(1)
  expect(served.code.client).not.toContain('SERVER_SECRET')
  expect(await callFromClient(served, 'module.fn')).toEqual(
    handler.includes('secret:') ? { secret: 'SERVER_SECRET' } : 'SERVER_SECRET',
  )
})

// compiled like a plain chain or rejected clearly
test('a server fn created through an optional call chain compiles like a plain chain or is rejected', async () => {
  const code = `${head}import { db } from './db.server'
export const fn = createServerFn()?.handler(async () => db.inner() ?? 'MARK_INNER_HANDLER')`
  const failure = await compileError(
    await host.case({ 'module.tsx': code, ...dbFiles }),
  )
  if (failure !== undefined) {
    expectCompileError(failure, {
      source: code,
      at: 'createServerFn()?.',
    })
    return
  }
  const served = await serveCase(host, {
    'module.tsx': code,
    ...dbFiles,
  })
  expectNotLoaded(await served.loads(), ['./db.server'])
  expect(served.code.client).not.toContain('MARK_INNER_HANDLER')
  expect(await callServerFnThroughCallers(served, 'module.fn')).toBe('inner')
})

// SPEC J4.6: a nested chain needing its function's call (`this`, `arguments`, `new.target`, `await`) or a later
// declaration keeps its semantics or is a compile error there, in every environment
describe('a nested server fn whose chain cannot move out of its function', () => {
  test.each([
    {
      name: '`this` of the function',
      code: `export function make(this: { label: string }) {
  const fn = createServerFn().handler(async () => this.label)
  return fn
}`,
      at: 'this.label',
      read: "module.make.call({ label: 'this' })",
      result: 'this',
    },
    {
      name: '`arguments` of the function',
      code: `export function make(..._labels: Array<string>) {
  const fn = createServerFn().handler(async () => arguments.length)
  return fn
}`,
      at: 'arguments.length',
      read: "module.make('a', 'b')",
      result: 2,
    },
    {
      name: '`new.target` of the function',
      code: `export function make() {
  const fn = createServerFn().handler(async () => new.target === undefined)
  return fn
}`,
      at: 'new.target',
      read: 'module.make()',
      result: true,
    },
    {
      name: 'an `await` of the function in its options',
      code: `const pick = async () => 'GET' as const
export async function make() {
  const fn = createServerFn({ method: await pick() }).handler(async () => 'awaited')
  return fn
}`,
      at: 'await pick()',
      read: 'await module.make()',
      result: 'awaited',
    },
    {
      name: 'a top-level block above a declaration its chain reads',
      code: `export const registry: Array<unknown> = []
{
  const inner = createServerFn()
    .validator(check)
    .handler(async ({ data }) => \`checked \${data}\`)
  registry.push(inner)
}
function check(value: unknown) {
  return String(value)
}`,
      at: 'createServerFn()\n',
      read: 'module.registry[0]',
      result: 'checked undefined',
    },
  ])(
    'works or is a compile error at it in every environment: $name',
    async ({ code, at, read, result }) => {
      const source = `${head}${code}`
      const startCase = await host.case({ 'module.tsx': source })
      const failures = {
        client: await compileError(startCase, 'client'),
        ssr: await compileError(startCase, 'ssr'),
      }
      for (const failure of Object.values(failures)) {
        if (failure !== undefined) {
          expectCompileError(failure, { source, at, column: true })
        }
      }
      if (failures.client === undefined && failures.ssr === undefined) {
        const served = await serveCase(host, { 'module.tsx': source })
        expect(await callServerFnThroughCallers(served, read)).toEqual(result)
      } else if (failures.client === undefined) {
        // the server refuses the module; the client still gives an RPC
        expect(
          await inPage(
            startCase,
            `const fn = ${read}\nreturn typeof fn === 'function' && typeof fn.url`,
          ),
        ).toBe('string')
      } else if (failures.ssr === undefined) {
        // The client refuses the module: server code still runs the handler
        expect(await callOnServer(startCase, read)).toEqual(result)
      }
    },
  )
})

// SPEC J4.6, G1: each declaration site gets its own id and runs its own handler
test('server fns at many declaration sites of one module each run their own handler', async () => {
  const sites = {
    object: `export const object = {
  method: createServerFn().handler(async () => 'SITE_method'),
  nested: { property: createServerFn().handler(async () => 'SITE_property') },
}`,
    array: `export const callbacks = [createServerFn().handler(async () => 'SITE_named')]`,
    static: `export class Api {
  static make = createServerFn().handler(async () => 'SITE_static')
}`,
    default: `export default createServerFn().handler(async () => 'SITE_default')`,
    calls: `export const made: Array<unknown> = []
made.push(createServerFn().handler(async () => 'SITE_first'))
made.push(createServerFn().handler(async () => 'SITE_second'))`,
    keys: `export const a = { get: createServerFn().handler(async () => 'SITE_a') }
export const b = { get: createServerFn().handler(async () => 'SITE_b') }
export const quoted = { 'get-it': createServerFn().handler(async () => 'SITE_quoted') }`,
  }
  const reads = {
    'module.object.method': 'SITE_method',
    'module.object.nested.property': 'SITE_property',
    'module.callbacks[0]': 'SITE_named',
    'module.Api.make': 'SITE_static',
    'module.default': 'SITE_default',
    'module.made[0]': 'SITE_first',
    'module.made[1]': 'SITE_second',
    'module.a.get': 'SITE_a',
    'module.b.get': 'SITE_b',
    "module.quoted['get-it']": 'SITE_quoted',
  }
  const served = await serveCase(host, {
    'module.tsx': `${head}${Object.values(sites).join('\n')}\n`,
  })
  expect(served.code.client).not.toContain('SITE_')
  const results: Record<string, unknown> = {}
  for (const read of Object.keys(reads)) {
    results[read] = await callServerFnThroughCallers(served, read)
  }
  expect(results).toEqual(reads)
})

// the second `x` and a property named `'x#1'` are distinct server fns
test("a property named 'x#1' beside two server fns named x: each runs its own handler", async () => {
  const served = await serveCase(host, {
    'module.tsx': `${head}export const one = { x: createServerFn().handler(async () => 'one.x') }
export const two = {
  x: createServerFn().handler(async () => 'two.x'),
  'x#1': createServerFn().handler(async () => "two['x#1']"),
}
`,
  })
  const reads = {
    'module.one.x': 'one.x',
    'module.two.x': 'two.x',
    "module.two['x#1']": "two['x#1']",
  }
  const results: Record<string, unknown> = {}
  for (const read of Object.keys(reads)) {
    results[read] = await callServerFnThroughCallers(served, read)
  }
  expect(results).toEqual(reads)
})
