/**
 * The compile-level RSC tier on Vite (`createStartHost({ rsc: true })`): client references (SPEC J4.17), the
 * server-fn provider (J4.1, J4.2, J4.12), RSC CSS (J7.2, J7.3) and dead-code removal on both servers (G16). Import
 * protection: start-compiler-rsc-import-protection.test.ts; Rsbuild: `integration/rsbuild/rsc-layers.test.ts`.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from './file-end'
import { createStartHost } from './start-host'
import type { StartHost } from './start-host'

let host: StartHost
const openHost = closeAfterAll()
beforeAll(async () => {
  host = await openHost(() => createStartHost({ rsc: true }))
}, 60_000)

describe('Vite with RSC: client references', () => {
  // SPEC J4.17
  test("a 'use client' module is a client reference in the rsc environment and a component in SSR and the client", async () => {
    const c = await host.case({
      'module.tsx': `'use client'
export function Box() {
  return <span>MARK_BOX_BODY</span>
}
`,
    })
    const rsc = await c.rsc()
    expect(rsc.Box.$$typeof).toBe(Symbol.for('react.client.reference'))
    expect(await c.served('module.tsx', 'rsc')).not.toContain('MARK_BOX_BODY')
    const ssr = await c.ssr()
    expect(typeof ssr.Box).toBe('function')
    expect(ssr.Box.$$typeof).toBeUndefined()
    const client = await c.client<string>(`return typeof module.Box`)
    expect(client.result).toBe('function')
  })
})

describe('Vite with RSC: the server-fn provider', () => {
  const serverFnModule = {
    'module.ts': `import { createServerFn } from '@tanstack/react-start'
export const greet = createServerFn().handler(() => 'MARK_GREET_HANDLER')
`,
  }

  test('SSR and the client serve no handler', async () => {
    const c = await host.case(serverFnModule)
    expect(await c.served('module.ts', 'ssr')).not.toContain(
      'MARK_GREET_HANDLER',
    )
    expect(await c.served('module.ts', 'client')).not.toContain(
      'MARK_GREET_HANDLER',
    )
  })

  // the provider's statement is the server fn: what it reads stays its own
  test.each([';', ''])(
    "a bare server fn statement ending with '%s' evaluates in the provider",
    async (end) => {
      const c = await host.case({
        'module.ts': `import { createServerFn } from '@tanstack/react-start'
createServerFn().handler(() => 'MARK_BARE')${end}
export const ready = 'MARK_READY'
`,
      })
      expect((await c.rsc('module.ts')).ready).toBe('MARK_READY')
    },
  )

  // SPEC J4.1, J4.2, J4.12: SSR's caller and the browser reach the provider's handler by id
  test(
    'a server fn called from SSR and from the browser runs the handler of the provider',
    { timeout: 15_000 },
    async () => {
      const c = await host.case(serverFnModule)
      expect(
        await c.inRequest(async () => (await c.ssr('module.ts')).greet()),
      ).toBe('MARK_GREET_HANDLER')
      const client = await c.client(`return settle(() => module.greet())`, {
        file: 'module.ts',
      })
      expect(client.result).toEqual({ value: 'MARK_GREET_HANDLER' })
    },
  )
})

// SPEC G16: the provider and SSR's caller each evaluate the module-level definitions their own code reads
describe('RSC: the caller and the provider', () => {
  const record = `export const calls: Array<string> = []
export const record = (name: string) => {
  calls.push(name)
  return name
}
`
  test.each([
    {
      name: 'a pattern with a leaf for a client-only fn and one for the handler',
      code: `import { createClientOnlyFn, createServerFn } from '@tanstack/react-start'
import { record } from './record'
const { clientOnly = record('client'), serverOnly = record('server'), kept } = (globalThis as any).removalCfg ?? {}
export const c = createClientOnlyFn(() => clientOnly)
export const fn = createServerFn().handler(async () => serverOnly)
export const k = kept
`,
    },
    {
      name: 'a pattern whose handler leaf is read through a helper',
      code: `import { createClientOnlyFn, createServerFn } from '@tanstack/react-start'
import { record } from './record'
const { clientOnly = record('client'), serverOnly = record('server'), kept } = (globalThis as any).removalCfg ?? {}
function read() { return serverOnly }
export const c = createClientOnlyFn(() => clientOnly)
export const fn = createServerFn().handler(async () => read())
export const k = kept
`,
    },
  ])('$name', { timeout: 15_000 }, async ({ code }) => {
    const c = await host.case({
      'module.tsx': code,
      'record.ts': record,
    })
    const ssr = await c.ssr()
    expect([...(await c.ssr('record.ts')).calls]).toEqual([])
    expect(await c.inRequest(() => ssr.fn())).toBe('server')
    expect([...(await c.ssr('record.ts')).calls]).toEqual([])
    expect([...(await c.rsc('record.ts')).calls]).toEqual(['server'])
    const client = await c.client(`module.c()
return [...(await load('record.ts')).calls]`)
    expect(client.result).toEqual(['client'])
  })
})

describe('Vite with RSC: RSC CSS', () => {
  /** Imports its own stylesheet (no component, so no per-component CSS) and renders a Flight stream. */
  const streamModule = {
    'page.css': `.page { color: rgb(1, 2, 3); }\n`,
    'module.tsx': `import { renderToReadableStream } from '@tanstack/react-start/rsc'
import './page.css'
export const direct = () => renderToReadableStream(<div className="page">MARK_DIRECT</div>)
export const ternary = (flag: boolean) =>
  renderToReadableStream(flag ? <span className="page">MARK_TRUE</span> : <div className="page">MARK_FALSE</div>)
`,
  }

  const text = async (stream: ReadableStream | Promise<ReadableStream>) =>
    new Response(await stream).text()

  // SPEC J7.2, J7.3
  test.for([
    { name: 'an element', render: (m: Record<string, any>) => m.direct() },
    {
      name: "a conditional's true branch",
      render: (m: Record<string, any>) => m.ternary(true),
    },
    {
      name: "a conditional's false branch",
      render: (m: Record<string, any>) => m.ternary(false),
    },
  ])(
    'renderToReadableStream of $name carries the stylesheet of its module',
    async ({ render }) => {
      const c = await host.case(streamModule)
      const payload = await text(render(await c.rsc()))
      expect(payload).toContain('MARK_')
      expect(payload).toContain(c.url('page.css'))
    },
  )
})
