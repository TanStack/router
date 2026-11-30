/**
 * Full-bundle dev (`bundledDev`): Rolldown's dev engine bundles the client
 * and reports file events through `watchChange` alone; SSR runs through the
 * module runner. Edits, removals and held compiles reach both, as in
 * unbundled dev (`start-dev-freshness.test.ts`, `start-dev-settlement.test.ts`).
 */
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import { callServerFn, startDevServer, startRequestFiles } from '../dev-server'
import type { ViolationInfo } from '../importProtection/public-types'
import type { Plugin } from 'vite'

type Server = Awaited<ReturnType<typeof startDevServer>>

const fns = (
  version: string,
) => `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_HANDLER_${version}')
export const label = () => 'MARK_LABEL_${version}'
`
const plain = `export const base = { handler: (fn: () => unknown) => fn }\n`
const factory = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`

/** A point a plugin hook waits at once armed, until released. */
function holdPoint() {
  let release!: () => void
  const released = new Promise<void>((r) => (release = r))
  let armed: (() => void) | null = null
  return {
    arm: () =>
      new Promise<void>((reached) => {
        armed = reached
      }),
    async wait() {
      const reached = armed
      if (reached) {
        armed = null
        reached()
        await released
      }
    },
    release,
  }
}

/** Holds environment `env`'s resolution of `specifier` at `gate`. */
function holdResolution(
  gate: ReturnType<typeof holdPoint>,
  specifier: string,
  env: string,
): Plugin {
  return {
    name: 'test:hold-resolution',
    enforce: 'pre',
    async resolveId(source) {
      if (this.environment.name === env && source === specifier) {
        await gate.wait()
      }
      return null
    },
  }
}

function bundledServer(
  files: Record<string, string>,
  plugins: Array<Plugin> = [],
) {
  return startDevServer({
    start: {},
    plugins: [react(), ...plugins],
    bundledDev: { entry: 'src/entry.ts' },
    files: {
      ...startRequestFiles,
      'harness/client-entry.ts': `export * from '../src/entry'\n`,
      ...files,
    },
  })
}

/** The markers the client bundle holds, rebuilt from the files as they are, sorted. */
async function marks(server: Server): Promise<Array<string>> {
  const code = Object.values(await server.clientBundle(true)).join('\n')
  return [...new Set(code.match(/MARK_\w+/g) ?? [])].sort()
}

const byId = async (server: Server, url: string) =>
  callServerFn(server, (await server.import(url)).fn)

describe('Vite full-bundle dev: SSR', () => {
  test('a server fn file saved while its SSR compile waits: the new server fn runs by id, the old one is gone', async () => {
    const gate = holdPoint()
    const server = await bundledServer(
      {
        'src/old-helper.ts': `export const helper = () => 'MARK_OLD'\n`,
        'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
import { helper } from './old-helper'
export const oldFn = createServerFn().handler(() => helper())
`,
        'src/entry.ts': `export * from './fns'\n`,
      },
      [holdResolution(gate, './old-helper', 'ssr')],
    )
    await server.clientBundle()
    const reached = gate.arm()
    const held = server.transform('/src/fns.ts', 'ssr').catch(() => null)
    await reached
    await server.edit({
      'src/fns.ts': `import { createServerFn } from '@tanstack/react-start'
export const newFn = createServerFn().handler(() => 'MARK_NEW')
`,
    })
    gate.release()
    await held
    const mod = await server.import('/src/fns.ts')
    expect(mod.oldFn).toBeUndefined()
    expect(await callServerFn(server, mod.newFn)).toBe('MARK_NEW')
  })

  test('a dependency edited into a builder while the importer’s SSR compile waits: the importer runs as a server fn, by id', async () => {
    const gate = holdPoint()
    const server = await bundledServer(
      {
        'src/b.ts': plain,
        'src/db.ts': `export const db = { x: () => 'MARK_DB' }\n`,
        'src/a.ts': `import { base } from './b'
import { db } from './db'
export const fn = base.handler(async () => db.x())
`,
        'src/entry.ts': `export { fn } from './a'\n`,
      },
      [holdResolution(gate, './db', 'ssr')],
    )
    await server.clientBundle()
    const reached = gate.arm()
    const held = server.transform('/src/a.ts', 'ssr').catch(() => null)
    await reached
    await server.edit({ 'src/b.ts': factory })
    gate.release()
    await held
    await server.settle()
    expect(await byId(server, '/src/a.ts')).toBe('MARK_DB')
    expect(server.logs.filter((log) => log.startsWith('error:'))).toEqual([])
  })

  // (a file outside the client bundle has no event in full-bundle dev: the
  // dev engine watches what it bundles)
  test('a server fn file removed and created again: gone by id, then back', async () => {
    const server = await bundledServer({
      'src/fns.ts': fns('V1'),
      'src/entry.ts': `export { label } from './fns'\n`,
    })
    const { fn } = await server.import('/src/fns.ts')
    expect(await callServerFn(server, fn)).toBe('MARK_HANDLER_V1')
    await server.edit({ 'src/fns.ts': null })
    await expect(callServerFn(server, fn)).rejects.toThrow()
    await server.edit({ 'src/fns.ts': fns('V2') })
    expect(await byId(server, '/src/fns.ts')).toBe('MARK_HANDLER_V2')
  })
})

describe('Vite full-bundle dev: the client bundle', () => {
  const entry = `export { fn, label } from './fns'\n`

  test('an edit: the bundle has the new client code and no handler', async () => {
    const server = await bundledServer({
      'src/fns.ts': fns('V1'),
      'src/entry.ts': entry,
    })
    expect(await marks(server)).toEqual(['MARK_LABEL_V1'])
    await server.edit({ 'src/fns.ts': fns('V2') })
    expect(await marks(server)).toEqual(['MARK_LABEL_V2'])
  })

  test('a file removed and created again: the bundle is back, without the handler', async () => {
    const server = await bundledServer({
      'src/fns.ts': fns('V1'),
      'src/entry.ts': entry,
    })
    expect(await marks(server)).toEqual(['MARK_LABEL_V1'])
    await server.edit({ 'src/fns.ts': null })
    await server.edit({ 'src/fns.ts': fns('V2') })
    expect(await marks(server)).toEqual(['MARK_LABEL_V2'])
  })

  test('a transform held across an edit of its file: the bundle equals a fresh server’s', async () => {
    const gate = holdPoint()
    const server = await bundledServer(
      {
        'src/helper.ts': `export const helper = () => 'MARK_HELPER'\n`,
        'src/fns.ts': `import { helper } from './helper'\n${fns('V1')}`,
        'src/entry.ts': entry,
      },
      [holdResolution(gate, './helper', 'client')],
    )
    expect(await marks(server)).toEqual(['MARK_LABEL_V1'])
    const reached = gate.arm()
    await server.write({
      'src/fns.ts': `import { helper } from './helper'\n${fns('V2')}`,
    })
    await reached
    await server.write({ 'src/fns.ts': fns('V3') })
    gate.release()
    await server.settle()
    const fresh = await bundledServer({
      'src/fns.ts': fns('V3'),
      'src/entry.ts': entry,
    })
    expect(await marks(server)).toEqual(await marks(fresh))
  })

  // (the dev engine reports the events after the held load returns: its
  // answer is the engine's current one when it reports)
  test('an asset load held across its file’s removal and creation: the bundle equals a fresh server’s, and the next build reports nothing', async () => {
    const gate = holdPoint()
    const reports: Array<string> = []
    const marked = `import '@tanstack/react-start/server-only'\nexport const secret = 'MARK_SECRET'\n`
    const unmarked = `export const secret = 'MARK_PLAIN'\n`
    const options = (held: boolean) => ({
      start: {
        importProtection: {
          behavior: 'mock' as const,
          allowImport: async () => {
            if (held) {
              await gate.wait()
            }
            return false
          },
          onViolation: (info: ViolationInfo) => {
            reports.push(info.specifier)
          },
        },
      },
      plugins: [react()],
      bundledDev: { entry: 'src/entry.ts' },
    })
    const files = (secret: string) => ({
      'harness/client-entry.ts': `export * from '../src/entry'\n`,
      'src/secret.ts': secret,
      'src/entry.ts': `import text from './secret.ts?raw'\nexport const raw = text\n`,
    })
    const server = await startDevServer({
      ...options(true),
      files: files(unmarked),
    })
    await server.clientBundle()
    const reached = gate.arm()
    await server.write({ 'src/secret.ts': marked })
    await reached
    await server.write({ 'src/secret.ts': null })
    await server.write({ 'src/secret.ts': unmarked })
    gate.release()
    await server.settle()
    const fresh = await startDevServer({
      ...options(false),
      files: files(unmarked),
    })
    const settled = reports.length
    expect(await marks(server)).toEqual(await marks(fresh))
    expect(reports.length).toBe(settled)
  })
})
