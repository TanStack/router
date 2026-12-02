/**
 * Vite dev: a module compiled against another file follows that file's
 * edits, and only the edits that change what it read (arch-merged v4 §6,
 * tests 1, 3 and 4). Each row runs with HMR and in full-bundle dev, where
 * Vite calls no `hotUpdate`. The client is read through its transform (a
 * GET of the module; in full-bundle dev the client is the bundle, so the
 * in-flight rows read SSR there); server code runs in real requests.
 */
import { describe, expect, test } from 'vitest'
import { callServerFn, startDevServer, startRequestFiles } from '../dev-server'
import { modulesContaining } from './importProtection/hosts'
import type { StartDevServerOptions } from '../dev-server'
import type { DevServer } from '@tanstack/compiler-test-utils/dev-server'
import type { Plugin } from 'vite'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

type Mode = 'HMR' | 'bundled dev'
const modes: Array<Mode> = ['HMR', 'bundled dev']

function open(mode: Mode, options: StartDevServerOptions) {
  return startDevServer({
    ...(mode === 'bundled dev' && { bundledDev: { entry: 'src/entry.ts' } }),
    ...options,
    files: {
      ...startRequestFiles,
      ...(mode === 'bundled dev' && {
        'harness/client-entry.ts': `export * from '../src/entry'\n`,
        'src/entry.ts': `export const entry = 'MARK_ENTRY'\n`,
      }),
      ...options.files,
    },
  })
}

/** Writes the files and waits for what the edit sends. */
async function apply(
  _mode: Mode,
  server: DevServer,
  files: Record<string, string | null>,
): Promise<void> {
  await server.edit(files)
}

/** The outcome of a call, as a value. */
const outcome = (run: () => Promise<unknown>) =>
  run().then(
    (value) => value,
    () => 'threw',
  )

const factory = (kind: 'Server' | 'Client') =>
  `export { create${kind}OnlyFn as only } from '@tanstack/react-start'\n`
const secret = (marker: 'server-only' | 'client-only' | null) =>
  `${marker ? `import '@tanstack/react-start/${marker}'\n` : ''}export const secret = () => 'MARK_SECRET'\n`

/**
 * Holds the first request of `src/reader.tsx` in `env` after `arm`:
 * `inside`, at the compile's resolution of `./late` (one of its reads,
 * beside its reads of `./factory` and `./secret`); `after`, in a plugin's
 * transform after the compile (its output is done).
 */
function holdReader(at: 'inside' | 'after', env: string) {
  let armed: { ms: number; reached: () => void } | null = null
  const take = async () => {
    const held = armed
    if (held) {
      armed = null
      held.reached()
      await sleep(held.ms)
    }
  }
  const ofReader = (id: string | undefined) =>
    id?.split('?')[0]!.endsWith('/src/reader.tsx') ?? false
  const plugin: Plugin =
    at === 'inside'
      ? {
          name: 'test:hold-inside',
          enforce: 'pre',
          async resolveId(source, importer) {
            if (
              source === './late' &&
              ofReader(importer) &&
              this.environment.name === env
            ) {
              await take()
            }
            return null
          },
        }
      : {
          name: 'test:hold-after',
          enforce: 'post',
          async transform(_code, id) {
            if (ofReader(id) && this.environment.name === env) {
              await take()
            }
            return null
          },
        }
  return {
    plugin,
    arm: (ms: number) =>
      new Promise<void>((reached) => {
        armed = { ms, reached }
      }),
  }
}

// test 1: the client (a GET of the module) where it is unbundled
describe('Vite dev (HMR): a client request in flight across an edit', () => {
  const mode: Mode = 'HMR'
  const reader = `import { only } from './factory'
import { secret } from './secret'
import { late } from './late'
export const guarded = only(() => 'MARK_LITERAL')
export const read = () => [secret(), late]
`
  const edits = {
    'a factory turned from client-only to server-only': {
      edit: { 'src/factory.ts': factory('Server') },
      marker: 'MARK_LITERAL',
    },
    'a server-only marker added to a file it reads': {
      edit: { 'src/secret.ts': secret('server-only') },
      marker: 'MARK_SECRET',
    },
  } as const
  test.each(
    Object.keys(edits).flatMap((name) =>
      (['inside', 'after'] as const).map((at) => [name, at] as const),
    ),
  )(
    '%s, the first request of a new text held %s the compile',
    async (name, at) => {
      const { edit, marker } = edits[name as keyof typeof edits]
      const hold = holdReader(at, 'client')
      const server = await open(mode, {
        plugins: [hold.plugin],
        start: { importProtection: { behavior: 'mock' } },
        files: {
          'src/factory.ts': factory('Client'),
          'src/secret.ts': secret(null),
          'src/late.ts': `export const late = 'MARK_LATE'\n`,
          'src/reader.tsx': reader,
        },
      })
      const served = async () =>
        modulesContaining(await server.load('/src/reader.tsx'), marker).length >
        0
      expect(await served()).toBe(true)
      // a new text: its first request is held
      const version = (v: string) =>
        `${reader}export const version = 'MARK_${v}'\n`
      await apply(mode, server, { 'src/reader.tsx': version('V2') })
      await expect
        .poll(() => server.transform('/src/reader.tsx'))
        .toContain('MARK_V2')
      await apply(mode, server, { 'src/reader.tsx': version('V3') })
      const reached = hold.arm(1_000)
      const held = server.transform('/src/reader.tsx')
      await reached
      const sent = server.hmr.length
      await apply(mode, server, edit)
      const body = await held
      expect(body).toContain('MARK_V3')
      if (at === 'inside' && marker === 'MARK_LITERAL') {
        // the compile read the edited file: it runs again before it answers
        expect(body).not.toContain(marker)
      }
      // the next GET follows the edit
      await expect.poll(served).toBe(false)
      // the client hears of the reader
      expect(
        server.hmr
          .slice(sent)
          .some(
            (m) =>
              m.environment === 'client' &&
              (m.type === 'full-reload' ||
                m.paths.some((p) => p.endsWith('/src/reader.tsx'))),
          ),
      ).toBe(true)
    },
  )
})

// test 1: a compile reads one file twice, the file edited in between
test('Vite dev (HMR): a file edited between two lookups of its names by one compile, its first lookup unchanged: the next request follows the edit', async () => {
  const hold = holdReader('inside', 'client')
  const factories = (b: 'Client' | 'Server') =>
    `export { createClientOnlyFn as a, create${b}OnlyFn as b } from '@tanstack/react-start'\n`
  const reader = `import { a } from './factory'
import { b } from './late'
export const kept = a(() => 'MARK_KEPT')
export const guarded = b(() => 'MARK_LITERAL')
`
  const server = await open('HMR', {
    plugins: [hold.plugin],
    files: {
      'src/factory.ts': factories('Client'),
      // (the lookup of `b` waits for the held resolution of `./late`)
      'src/late.ts': `export { b } from './factory'\n`,
      'src/reader.tsx': reader,
    },
  })
  const served = async () =>
    (await server.transform('/src/reader.tsx')).includes('MARK_LITERAL')
  expect(await served()).toBe(true)
  await apply('HMR', server, {
    'src/reader.tsx': `${reader}export const version = 'MARK_V2'\n`,
  })
  const reached = hold.arm(1_000)
  const held = server.transform('/src/reader.tsx')
  await reached
  await apply('HMR', server, { 'src/factory.ts': factories('Server') })
  expect(await held).toContain('MARK_V2')
  await expect.poll(served).toBe(false)
})

// test 1 in full-bundle dev: the client is the bundle, so a server request
describe('Vite dev (bundled dev): a server request in flight across an edit', () => {
  const reader = `import { createServerFn } from '@tanstack/react-start'
import { only } from './factory'
import { secret } from './secret'
import { late } from './late'

const guarded = only(() => 'MARK_LITERAL')

export const fn = createServerFn().handler(async () => [guarded(), secret(), late].join(' '))
`
  const before = 'MARK_LITERAL MARK_SECRET MARK_LATE'
  const edits = {
    'a factory turned from server-only to client-only': {
      'src/factory.ts': factory('Client'),
    },
    'a client-only marker added to a file it reads': {
      'src/secret.ts': secret('client-only'),
    },
  } as const
  test.each(
    Object.keys(edits).flatMap((name) =>
      (['inside', 'after'] as const).map((at) => [name, at] as const),
    ),
  )(
    '%s, the first request of a new text held %s the compile',
    async (name, at) => {
      const hold = holdReader(at, 'ssr')
      const server = await open('bundled dev', {
        plugins: [hold.plugin],
        start: { importProtection: { behavior: 'mock' } },
        files: {
          'src/factory.ts': factory('Server'),
          'src/secret.ts': secret(null),
          'src/late.ts': `export const late = 'MARK_LATE'\n`,
          'src/reader.tsx': reader,
        },
      })
      const { fn } = await server.import('/src/reader.tsx')
      expect(await callServerFn(server, fn)).toBe(before)
      await server.edit({ 'src/reader.tsx': `// v2\n${reader}` })
      const reached = hold.arm(1_000)
      const held = outcome(() => callServerFn(server, fn))
      await reached
      await server.edit(edits[name as keyof typeof edits])
      const answered = await held
      const next = await outcome(() => callServerFn(server, fn))
      expect(next).not.toBe(before)
      // one state's answer, never a mix: the text before the edit, or after
      // (the compile read the edited file: it runs again before it answers)
      expect(at === 'inside' ? [next] : [before, next]).toContain(answered)
    },
  )
})

describe.each(modes)('Vite dev (%s): what a reader read changes', (mode) => {
  // test 3: a local export overriding the Start package's star export
  test('a barrel whose local createClientOnlyFn is deleted, then put back: each next answer is a fresh compile', async () => {
    const override = `export function createClientOnlyFn(fn: () => string) {
  return fn
}
`
    const server = await open(mode, {
      files: {
        'src/start.ts': `export * from '@tanstack/react-start'\n${override}`,
        'src/reader.ts': `import { createClientOnlyFn } from './start'
export const value = createClientOnlyFn(() => 'MARK_VALUE')
`,
      },
    })
    const value = async () =>
      (await server.transform('/src/reader.ts', 'ssr')).includes('MARK_VALUE')
    expect(await value()).toBe(true)
    await apply(mode, server, {
      'src/start.ts': `export * from '@tanstack/react-start'\n`,
    })
    await expect.poll(value).toBe(false)
    await apply(mode, server, {
      'src/start.ts': `export * from '@tanstack/react-start'\n${override}`,
    })
    await expect.poll(value).toBe(true)
  })

  /**
   * The names of the namespace `src/reader.ts` imports of the file a rule
   * denies in SSR, `src/kit.ts`: before `edit`, after it, and on a server
   * started with the edited files.
   */
  async function mockNames(
    kit: string,
    edit: Record<string, string>,
  ): Promise<{ before: unknown; after: unknown; fresh: unknown }> {
    const options: StartDevServerOptions = {
      start: {
        importProtection: {
          behavior: 'mock',
          server: { files: ['**/src/kit.ts'] },
        },
      },
      files: {
        'src/kit.ts': kit,
        'src/reader.ts': `import * as kit from './kit'
export const names = () => Object.keys(kit).sort()
export const read = () => [kit.alpha, (kit as any).beta]
`,
      },
    }
    const names = async (server: DevServer) =>
      ((await server.import('/src/reader.ts')).names as () => unknown)()
    const server = await open(mode, options)
    const before = await names(server)
    const fresh = await names(
      await open(mode, { ...options, files: { ...options.files, ...edit } }),
    )
    await apply(mode, server, edit)
    await expect.poll(() => names(server)).toEqual(fresh)
    return { before, after: await names(server), fresh }
  }

  const exporting = (names: Array<string>) =>
    `${names.map((n) => `export const ${n} = () => 'MARK_${n}'`).join('\n')}\n`

  // test 3: the mock of a denied namespace import lists the target's names
  test('an export added to a denied file a namespace import reads: the mock lists what a fresh compile lists', async () => {
    const { before, after, fresh } = await mockNames(exporting(['alpha']), {
      'src/kit.ts': exporting(['alpha', 'gamma']),
    })
    expect(before).not.toEqual(fresh)
    expect(after).toEqual(fresh)
  })

  // test 3: a denied file that does not parse
  test('a denied file that does not parse: the mock has the names the importer reads, and a default', async () => {
    const server = await open(mode, {
      start: {
        importProtection: {
          behavior: 'mock',
          server: { files: ['**/src/kit.ts'] },
        },
      },
      files: {
        'src/kit.ts': `export const alpha = (\n`,
        'src/reader.ts': `import * as kit from './kit'
export const names = () => Object.keys(kit).sort()
export const read = () => [kit.alpha, kit.beta]
`,
      },
    })
    expect(
      ((await server.import('/src/reader.ts')).names as () => unknown)(),
    ).toEqual(['alpha', 'beta', 'default'])
  })

  // test 3: a bare import a file rule denies, with an allowed file behind it
  test('a bare import of a denied file, deleted with an allowed fallback behind it: the report and the mock go', async () => {
    const side = `__kitSide_${mode.replace(/\W/g, '')}`
    const reports: Array<string> = []
    const server = await open(mode, {
      start: {
        importProtection: {
          behavior: 'mock',
          server: { files: ['**/src/kit.ts'] },
          onViolation: (info) => {
            reports.push(info.specifier)
          },
        },
      },
      files: {
        'src/kit.ts': `;(globalThis as any).${side} = 'MARK_DENIED'\n`,
        'src/kit/index.ts': `;(globalThis as any).${side} = 'MARK_FALLBACK'\n`,
        'src/reader.ts': `import './kit'\nexport const side = () => (globalThis as any).${side}\n`,
      },
    })
    const read = async () =>
      ((await server.import('/src/reader.ts')).side as () => unknown)()
    expect(await read()).toBeUndefined()
    expect(reports).toEqual(['./kit'])
    await apply(mode, server, { 'src/kit.ts': null })
    await expect.poll(read).toBe('MARK_FALLBACK')
    expect(reports).toEqual(['./kit'])
  })
})

describe.each(modes)('Vite dev (%s): an edit undone', (mode) => {
  const readerOf = (from: string) => `import { use } from './${from}'
export const read = use(() => 'MARK_BLUE')
`
  const clientOnly = `export { createClientOnlyFn as use } from '@tanstack/react-start'\n`

  // the edit's compile is held at its resolution of `./use2` until after the
  // undo was requested: the undo answers from what it compiled before
  test('while the compile of the edit is held: the restored text follows the file it reads', async () => {
    let held: (() => void) | null = null
    let release!: () => void
    const released = new Promise<void>((r) => (release = r))
    const hold: Plugin = {
      name: 'test:hold-use2',
      enforce: 'pre',
      async resolveId(source, importer) {
        if (
          held &&
          source === './use2' &&
          importer?.split('?')[0]!.endsWith('/src/reader.ts') &&
          this.environment.name === 'ssr'
        ) {
          const reached = held
          held = null
          reached()
          await released
        }
        return null
      },
    }
    const server = await open(mode, {
      plugins: [hold],
      files: {
        'src/use.ts': clientOnly,
        'src/use2.ts': clientOnly,
        'src/reader.ts': readerOf('use'),
      },
    })
    const read = () =>
      outcome(async () => (await server.import('/src/reader.ts')).read())
    expect(await read()).toBe('threw')

    const reached = new Promise<void>((r) => (held = r))
    await server.write({ 'src/reader.ts': readerOf('use2') })
    const edited = server.transform('/src/reader.ts', 'ssr').catch(() => '')
    await reached
    await apply(mode, server, { 'src/reader.ts': readerOf('use') })
    await server.transform('/src/reader.ts', 'ssr')
    release()
    await edited

    await apply(mode, server, {
      'src/use.ts': `export const use = <T,>(fn: T) => fn\n`,
    })
    await expect.poll(read).toBe('MARK_BLUE')
  })

  // the first compile of a text is held at its resolution of `./late`, after
  // it read `./use`, while another text comes, `./use` changes and the text
  // comes back: the compile of the text that came back answers from then on,
  // and follows `./use`
  test.each(['after', 'before'] as const)(
    'the first compile of a text held while the file it read is edited and the text undone to, released %s the compile of the undo: the restored text follows the file it reads',
    async (order) => {
      const restored = `import { use } from './use'
import { late } from './late'
export const read = use(() => 'MARK_BLUE')
export const after = () => late
`
      let next: { reached: () => void; released: Promise<void> } | null = null
      const hold: Plugin = {
        name: 'test:hold-late',
        enforce: 'pre',
        async resolveId(source, importer) {
          if (
            next &&
            source === './late' &&
            importer?.split('?')[0]!.endsWith('/src/reader.ts') &&
            this.environment.name === 'ssr'
          ) {
            const taken = next
            next = null
            taken.reached()
            await taken.released
          }
          return null
        },
      }
      /** Holds the next compile of the reader at its resolution of `./late`. */
      const arm = () => {
        let release!: () => void
        const released = new Promise<void>((r) => (release = r))
        const reached = new Promise<void>(
          (r) => (next = { reached: r, released }),
        )
        return { reached, release }
      }
      const server = await open(mode, {
        plugins: [hold],
        files: {
          'src/use.ts': clientOnly,
          'src/late.ts': `export const late = 'MARK_LATE'\n`,
          'src/reader.ts': `// v0\n${restored}`,
        },
      })
      const read = () =>
        outcome(async () => (await server.import('/src/reader.ts')).read())
      const transform = () =>
        server.transform('/src/reader.ts', 'ssr').catch(() => '')
      expect(await read()).toBe('threw')

      const first = arm()
      await server.write({ 'src/reader.ts': restored })
      const firstDone = transform()
      await first.reached
      await apply(mode, server, {
        'src/reader.ts': `export const read = () => 'MARK_OTHER'\n`,
      })
      await transform()
      await apply(mode, server, {
        'src/use.ts': `export const use = <T,>(fn: T) => fn\n`,
      })
      if (order === 'after') {
        await apply(mode, server, { 'src/reader.ts': restored })
        expect(await transform()).toContain('MARK_BLUE')
        first.release()
        await firstDone
        await apply(mode, server, { 'src/reader.ts': restored })
      } else {
        const second = arm()
        await apply(mode, server, { 'src/reader.ts': restored })
        const undone = transform()
        await second.reached
        first.release()
        await firstDone
        // a request of the text while its compile is held shares it
        await apply(mode, server, { 'src/reader.ts': restored })
        const shared = transform()
        await sleep(200)
        second.release()
        expect(await undone).toContain('MARK_BLUE')
        expect(await shared).toContain('MARK_BLUE')
      }
      await expect.poll(read).toBe('MARK_BLUE')

      // a later edit of the file it reads
      await apply(mode, server, { 'src/use.ts': clientOnly })
      await expect.poll(read).toBe('threw')
    },
  )
})

// the client keeps an answer across an edit of a file it imports (Vite
// reuses it), so only the compiler's eviction asks again: the first compile
// of a text is held at its resolution of `./use` while another text comes,
// another reader of `./use` is evicted and the text comes back; the first
// compile, released after or before the undo's, leaves the undo's answer
// following `./use`
test.each(['after', 'before'] as const)(
  'Vite dev (HMR): the first compile of a text held while another reader is evicted and the text undone to, released %s the compile of the undo: the restored text follows the file it reads',
  async (order) => {
    const restored = `import { use } from './use'
export const kept = use(() => 'MARK_BLUE')
`
    const ofReader = (id: string | undefined) =>
      id?.split('?')[0]!.endsWith('/src/reader.ts') ?? false
    let next: { reached: () => void; released: Promise<void> } | null = null
    // (each compile resolves `./use` once; Vite's import analysis resolves
    // it again after the compile)
    const hold: Plugin = {
      name: 'test:hold-use',
      enforce: 'pre',
      async resolveId(source, importer) {
        if (
          next &&
          source === './use' &&
          ofReader(importer) &&
          this.environment.name === 'client'
        ) {
          const taken = next
          next = null
          taken.reached()
          await taken.released
        }
        return null
      },
    }
    /** Holds the next resolution of `./use` by the reader. */
    const arm = () => {
      let release!: () => void
      const released = new Promise<void>((r) => (release = r))
      const reached = new Promise<void>(
        (r) => (next = { reached: r, released }),
      )
      return { reached, release }
    }
    // (a transform of the reader after the compiler's: its compile returned)
    let compiled: (() => void) | null = null
    const after: Plugin = {
      name: 'test:reader-compiled',
      enforce: 'post',
      transform(_code, id) {
        if (ofReader(id) && this.environment.name === 'client') {
          compiled?.()
        }
        return null
      },
    }
    const only = (kind: 'Server' | 'Client') =>
      `export { create${kind}OnlyFn as use } from '@tanstack/react-start'\n`
    const server = await open('HMR', {
      plugins: [hold, after],
      files: {
        'src/use.ts': only('Server'),
        'src/reader.ts': `// v0\n${restored}`,
        'src/other.ts': `import { use } from './use'
export const other = use(() => 'MARK_OTHER_READER')
`,
      },
    })
    const transform = () => server.transform('/src/reader.ts').catch(() => '')
    const served = async () => (await transform()).includes('MARK_BLUE')
    expect(await served()).toBe(false)
    await server.transform('/src/other.ts')

    await apply('HMR', server, { 'src/reader.ts': restored })
    const first = arm()
    const firstDone = transform()
    await first.reached
    await apply('HMR', server, {
      'src/reader.ts': `export const kept = () => 'MARK_OTHER'\n`,
    })
    await transform()
    // `src/other.ts` read `./use`
    await apply('HMR', server, { 'src/use.ts': only('Client') })
    await apply('HMR', server, { 'src/use.ts': only('Server') })
    await apply('HMR', server, { 'src/reader.ts': restored })
    const second = arm()
    const undone = transform()
    await second.reached
    /** Releases the first compile; if it runs again, that compile is held at `./use`. */
    const releaseFirst = async () => {
      const again = arm()
      const returned = new Promise<void>((r) => (compiled = r))
      first.release()
      const ranAgain = await Promise.race([
        again.reached.then(() => true),
        returned.then(() => false),
      ])
      compiled = null
      if (!ranAgain) {
        next = null
      }
      return again.release
    }
    let releaseAgain: () => void
    if (order === 'after') {
      second.release()
      expect(await undone).not.toContain('MARK_BLUE')
      releaseAgain = await releaseFirst()
    } else {
      releaseAgain = await releaseFirst()
      second.release()
      expect(await undone).not.toContain('MARK_BLUE')
    }
    await apply('HMR', server, { 'src/use.ts': only('Client') })
    releaseAgain()
    await firstDone
    await expect.poll(served).toBe(true)
  },
)

describe.each(modes)(
  'Vite dev (%s): edits of a file and its reader together',
  (mode) => {
    const readerOf = (
      tag: string,
    ) => `import { createClientOnlyFn } from './start'
export const value = createClientOnlyFn(() => 'MARK_${tag}')
`
    const barrel = (override: boolean) =>
      `export * from '@tanstack/react-start'\n${override ? `export function createClientOnlyFn(fn: () => string) {\n  return fn\n}\n` : ''}`
    const markers = async (server: DevServer, url: string) =>
      (await server.transform(url, 'ssr')).match(/MARK_\w+/g) ?? []

    // test 4, both orders of one edit
    test.each([
      ['the file first', ['src/start.ts', 'src/reader.ts']],
      ['the reader first', ['src/reader.ts', 'src/start.ts']],
    ] as const)(
      '%s: the answer is a fresh compile of both',
      async (_, order) => {
        const server = await open(mode, {
          files: {
            'src/start.ts': barrel(true),
            'src/reader.ts': readerOf('V1'),
          },
        })
        expect(await markers(server, '/src/reader.ts')).toEqual(['MARK_V1'])
        const next: Record<string, string> = {
          'src/start.ts': barrel(false),
          'src/reader.ts': readerOf('V2'),
        }
        await apply(
          mode,
          server,
          Object.fromEntries(order.map((f) => [f, next[f]!])),
        )
        await expect.poll(() => markers(server, '/src/reader.ts')).toEqual([])
        await apply(mode, server, { 'src/start.ts': barrel(true) })
        await expect
          .poll(() => markers(server, '/src/reader.ts'))
          .toEqual(['MARK_V2'])
      },
    )

    // test 4: five files in one burst
    test('five files in one burst: each reader answers as a fresh compile', async () => {
      const readers = ['one', 'two', 'three']
      const server = await open(mode, {
        files: {
          'src/start.ts': barrel(true),
          'src/other.ts': `export const other = 'MARK_OTHER_V1'\n`,
          ...Object.fromEntries(
            readers.map((r) => [`src/${r}.ts`, readerOf(r.toUpperCase())]),
          ),
        },
      })
      for (const r of readers) {
        expect(await markers(server, `/src/${r}.ts`)).toEqual([
          `MARK_${r.toUpperCase()}`,
        ])
      }
      await apply(mode, server, {
        'src/start.ts': barrel(false),
        'src/other.ts': `export const other = 'MARK_OTHER_V2'\n`,
        'src/one.ts': readerOf('ONE_V2'),
        'src/two.ts': `// edited\n${readerOf('TWO')}`,
        'src/three.ts': `${readerOf('THREE')}// edited\n`,
      })
      for (const r of readers) {
        await expect.poll(() => markers(server, `/src/${r}.ts`)).toEqual([])
      }
    })
  },
)
