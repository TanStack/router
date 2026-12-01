/**
 * Vite dev: which readers an edit of another module updates, and how often
 * (arch-merged v4 §6, test 2). Counts of updates, which a correct compiler
 * need not send the same way. Every module accepts its own updates, so an
 * update of a reader is the compiler's, never Vite's propagation.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startDevServer } from '../../dev-server'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { Plugin } from 'vite'

const accept = `if (import.meta.hot) import.meta.hot.accept()\n`
const target = (kind: 'Client' | 'Server', rest = '') =>
  `export { create${kind}OnlyFn as only } from '@tanstack/react-start'
export const other = (fn: () => string) => fn
${rest}${accept}`

const readers = (from: string) => ({
  'src/r1.ts': `import { only } from '${from}'\nexport const a = only(() => 'MARK_1')\n${accept}`,
  'src/r2.ts': `import { other } from '${from}'\nexport const b = other(() => 'MARK_2')\n${accept}`,
})

/** A file the client denies, and `r3`, whose mock of it lists its names. */
const listed = (names: Array<string>) => ({
  'src/list.ts': `import '@tanstack/react-start/server-only'
${names.map((n) => `export const ${n} = () => 'MARK_A'`).join('\n')}
${accept}`,
  'src/r3.ts': `import * as list from './list'\nexport const names = Object.keys(list)\n${accept}`,
})

/** How many client updates name each reader. */
function updated(sent: Awaited<ReturnType<DevServer['edit']>>) {
  const counts: Record<string, number> = {}
  for (const m of sent) {
    if (m.environment !== 'client') {
      continue
    }
    for (const p of m.paths) {
      const name = /\/src\/(r\d)\.ts$/.exec(p)?.[1]
      if (name) {
        counts[name] = (counts[name] ?? 0) + 1
      }
    }
  }
  return counts
}

async function loadAll(server: DevServer) {
  for (const r of ['r1', 'r2', 'r3']) {
    if (existsSync(server.file(`src/${r}.ts`))) {
      await server.load(`/src/${r}.ts`)
    }
  }
}

describe('Vite dev: a self-accepting file other modules read', () => {
  test('a body edit updates no reader; an added export, the reader that lists the file; a kind edit, each reader of that export once', async () => {
    const server = await startDevServer({
      start: { importProtection: { behavior: 'mock' } },
      files: {
        'src/kit.ts': target('Client'),
        ...readers('./kit'),
        ...listed(['alpha']),
      },
    })
    await loadAll(server)
    expect(
      updated(
        await server.edit({
          'src/kit.ts': target('Client').replace('=> fn', '=> { return fn }'),
        }),
      ),
    ).toEqual({})
    await loadAll(server)
    // (only the lister; the denied file's own edit also updates its mock's
    // importer, outside what it read)
    expect(
      Object.keys(
        updated(
          await server.edit({
            'src/kit.ts': target('Client', `export const extra = 1\n`),
            ...listed(['alpha', 'beta']),
          }),
        ),
      ),
    ).toEqual(['r3'])
    await loadAll(server)
    expect(
      updated(
        await server.edit({
          'src/kit.ts': target('Server', `export const extra = 1\n`),
        }),
      ),
    ).toEqual({ r1: 1 })
  })
})

describe('Vite dev: a file a reader no longer reads', () => {
  test('a file that did not parse, which the reader stopped importing: its edit updates no reader', async () => {
    const reader = (from: string) =>
      `import { only } from '${from}'\nexport const a = only(() => 'MARK_1')\n${accept}`
    const server = await startDevServer({
      files: {
        'src/broken.ts': `export const only = (\n`,
        'src/kit.ts': target('Client'),
        'src/r1.ts': reader('./broken'),
      },
    })
    await server.transform('/src/r1.ts')
    await server.edit({ 'src/r1.ts': reader('./kit') })
    await server.transform('/src/r1.ts')
    expect(
      updated(
        await server.edit({ 'src/broken.ts': `export const only = ((\n` }),
      ),
    ).toEqual({})
  })
})

describe('Vite dev: a virtual module other modules read', () => {
  /** `virtual:kit`, loaded from `src/kit.source`, which its `load` watches. */
  const virtualKit = (root: () => string): Plugin => ({
    name: 'test:virtual-kit',
    resolveId(source) {
      return source === 'virtual:kit' ? '\0virtual:kit' : null
    },
    load(id) {
      if (id !== '\0virtual:kit') {
        return null
      }
      const file = path.join(root(), 'src/kit.source')
      this.addWatchFile(file)
      return readFileSync(file, 'utf8')
    },
  })

  test('a kind edit updates each reader once; after a body edit, each reader answers as a fresh compile', async () => {
    let root = ''
    const server = await startDevServer({
      plugins: [virtualKit(() => root)],
      files: {
        'src/kit.source': target('Client'),
        ...readers('virtual:kit'),
      },
    })
    root = server.root
    await loadAll(server)
    const sent = updated(
      await server.edit({ 'src/kit.source': target('Server') }),
    )
    // (every reader of a virtual module goes at its update, unasked)
    expect(sent).toEqual({ r1: 1, ...(sent.r2 && { r2: 1 }) })
    await server.edit({
      'src/kit.source': target('Server').replace('=> fn', '=> { return fn }'),
    })
    for (const [r, marker, kept] of [
      ['r1', 'MARK_1', false],
      ['r2', 'MARK_2', true],
    ] as const) {
      expect((await server.transform(`/src/${r}.ts`)).includes(marker)).toBe(
        kept,
      )
    }
  })
})
