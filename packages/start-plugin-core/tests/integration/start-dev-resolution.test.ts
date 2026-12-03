/**
 * What a dev server's compiles resolve after edits that change no compiled
 * module (a `package.json` edit or removal, a registry change, a throwing
 * resolver), on running Vite and Rsbuild dev servers.
 */
import { existsSync } from 'node:fs'
import { rm, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import {
  expectNoDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import { callServerFn, startDevServer, startRequestFiles } from '../dev-server'
import { startRsbuildStartDevServer } from '../rsbuild-dev-server'
import type { RsbuildPlugin } from '@rsbuild/core'
import type { Plugin } from 'vite'

const plain = `export const base = { handler: (fn: () => unknown) => fn }\n`
const builder = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`
const importer = `import { base } from '#lib'
export const fn = base.handler(async () => 'MARK_HANDLER')
`
const packageJson = (target: string) =>
  JSON.stringify({ private: true, type: 'module', imports: { '#lib': target } })

const linkedExports = (target: string) =>
  JSON.stringify({ name: 'acme-lib', type: 'module', exports: { '.': target } })

describe('a package.json edit changes what a specifier resolves to', () => {
  const app = (first: string) => ({
    'package.json': packageJson(first),
    'src/lib/plain.ts': plain,
    'src/lib/builder.ts': builder,
    'src/a.ts': importer,
  })
  const toBuilder = packageJson('./src/lib/builder.ts')
  const toPlain = packageJson('./src/lib/plain.ts')

  test('Vite `imports`, plain to builder: the next compile of an importer strips the handler', async () => {
    const server = await startDevServer({
      files: app('./src/lib/plain.ts'),
    })
    expect(await server.transform('/src/a.ts')).toContain('MARK_HANDLER')
    await server.edit({ 'package.json': toBuilder })
    await server.edit({ 'src/a.ts': `${importer}// edited\n` })
    expect(await server.transform('/src/a.ts')).not.toContain('MARK_HANDLER')
  })

  test('Vite `imports`, builder to plain: the next compile of an importer keeps the handler', async () => {
    const server = await startDevServer({
      files: app('./src/lib/builder.ts'),
    })
    expect(await server.transform('/src/a.ts')).not.toContain('MARK_HANDLER')
    await server.edit({ 'package.json': toPlain })
    await server.edit({ 'src/a.ts': `${importer}// edited\n` })
    expect(await server.transform('/src/a.ts')).toContain('MARK_HANDLER')
  })

  // the compile's resolution of `#lib` is held once the resolver answered,
  // while the package.json that decides it is edited
  test('Vite `imports`, plain to builder while a compile of the importer holds its answer: the next compile strips the handler', async () => {
    let next: { reached: () => void; released: Promise<void> } | null = null
    const hold: Plugin = {
      name: 'test:hold-lib',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        if (
          next &&
          source === '#lib' &&
          importer?.split('?')[0]!.endsWith('/src/a.ts') &&
          this.environment.name === 'client'
        ) {
          const taken = next
          next = null
          const resolved = await this.resolve(source, importer, {
            ...options,
            skipSelf: true,
          })
          taken.reached()
          await taken.released
          return resolved
        }
        return null
      },
    }
    const server = await startDevServer({
      plugins: [hold],
      files: app('./src/lib/plain.ts'),
    })
    expect(await server.transform('/src/a.ts')).toContain('MARK_HANDLER')
    await server.edit({ 'src/a.ts': `${importer}// edited\n` })
    let release!: () => void
    const released = new Promise<void>((r) => (release = r))
    const reached = new Promise<void>((r) => (next = { reached: r, released }))
    const held = server.transform('/src/a.ts')
    await reached
    await server.edit({ 'package.json': toBuilder })
    release()
    await held
    await expect
      .poll(async () =>
        (await server.transform('/src/a.ts')).includes('MARK_HANDLER'),
      )
      .toBe(false)
  })

  const rsbuildApp = (files: Record<string, string>) =>
    startRsbuildStartDevServer({
      compileTimeout: 20_000,
      files: {
        ...files,
        'src/entry.ts': `import { fn } from './a'\n;(globalThis as any).fn = fn\n`,
      },
    })
  const clientOutput = async (server: {
    outputs: (env: string) => Promise<Record<string, string>>
  }) => Object.values(await server.outputs('client')).join('\n')

  test('Rsbuild `imports`, plain to builder: the handler leaves the client', async () => {
    const server = await rsbuildApp(app('./src/lib/plain.ts'))
    expect(await clientOutput(server)).toContain('MARK_HANDLER')
    await server.edit({ 'package.json': toBuilder })
    expect(await clientOutput(server)).not.toContain('MARK_HANDLER')
  })

  test('Rsbuild `imports`, builder to plain: the handler comes back', async () => {
    const server = await rsbuildApp(app('./src/lib/builder.ts'))
    expect(await clientOutput(server)).not.toContain('MARK_HANDLER')
    await server.edit({ 'package.json': toPlain })
    expect(await clientOutput(server)).toContain('MARK_HANDLER')
  })

  const linked = (target: string) => ({
    'packages/acme/package.json': linkedExports(target),
    'packages/acme/plain.ts': plain,
    'packages/acme/builder.ts': builder,
    'src/a.ts': `import { base } from 'acme-lib'
export const fn = base.handler(async () => 'MARK_HANDLER')
`,
  })

  const editLinkedExports = async (first: string, then: string) => {
    const server = await startRsbuildStartDevServer({
      compileTimeout: 20_000,
      symlinks: { 'node_modules/acme-lib': 'packages/acme' },
      files: {
        ...linked(first),
        'src/entry.ts': `import { fn } from './a'\n;(globalThis as any).fn = fn\n`,
      },
    })
    const before = await clientOutput(server)
    // Rspack may not rebuild for this file alone.
    await server.write({ 'packages/acme/package.json': linkedExports(then) })
    await server.settle({
      accept: (relative) => relative === 'packages/acme/package.json',
    })
    await server.edit({
      'src/a.ts': `${linked(first)['src/a.ts']}// edited\n`,
    })
    return { before, after: await clientOutput(server) }
  }

  test('Rsbuild `exports` of a linked package, builder to plain: the handler comes back', async () => {
    const { before, after } = await editLinkedExports(
      './builder.ts',
      './plain.ts',
    )
    expect(before).not.toContain('MARK_HANDLER')
    expect(after).toContain('MARK_HANDLER')
  })

  // Rspack reports no event for that package.json when the old target imports
  // nothing; the importer's own save moves the file set.
  test('Rsbuild `exports` of a linked package, plain to builder: the handler leaves the client', async () => {
    const { before, after } = await editLinkedExports(
      './plain.ts',
      './builder.ts',
    )
    expect(before).toContain('MARK_HANDLER')
    expect(after).not.toContain('MARK_HANDLER')
  })
})

// an editor's atomic save: the file goes and comes back within the
// watcher's window, which reports one change. A compile resolves `./use`
// meanwhile (to `./use/index.ts`) and holds the answer across the change
test('Vite dev: a file saved atomically while a compile resolves an import to the file beside it: the next answer resolves to the file', async () => {
  let gate: {
    entered: () => void
    proceed: Promise<void>
    resolved: (id: string | undefined) => void
    released: Promise<void>
  } | null = null
  const hold: Plugin = {
    name: 'test:hold-use',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (
        gate &&
        source === './use' &&
        importer?.split('?')[0]!.endsWith('/src/reader.ts') &&
        this.environment.name === 'client'
      ) {
        const taken = gate
        gate = null
        taken.entered()
        await taken.proceed
        const resolved = await this.resolve(source, importer, {
          ...options,
          skipSelf: true,
        })
        taken.resolved(resolved?.id)
        await taken.released
        return resolved
      }
      return null
    },
  }
  const only = (kind: 'Server' | 'Client') =>
    `export { create${kind}OnlyFn as use } from '@tanstack/react-start'\n`
  const reader = `import { use } from './use'
export const kept = use(() => 'MARK_BLUE')
`
  const server = await startDevServer({
    plugins: [hold],
    files: {
      'src/use.ts': only('Client'),
      'src/use/index.ts': only('Server'),
      'src/reader.ts': reader,
    },
  })
  const served = async () =>
    (await server.transform('/src/reader.ts')).includes('MARK_BLUE')
  expect(await served()).toBe(true)
  await server.edit({ 'src/reader.ts': `${reader}// edited\n` })
  let proceed!: () => void
  let release!: () => void
  const proceeding = new Promise<void>((r) => (proceed = r))
  const released = new Promise<void>((r) => (release = r))
  let resolved!: Promise<string | undefined>
  const entered = new Promise<void>((entered) => {
    resolved = new Promise((r) => {
      gate = { entered, proceed: proceeding, resolved: r, released }
    })
  })
  const held = server.transform('/src/reader.ts')
  await entered
  const seen = server.events.length
  const file = server.file('src/use.ts')
  await rm(file)
  proceed()
  expect(await resolved).toMatch(/\/src\/use\/index\.ts$/)
  await writeFile(file, only('Client'))
  await expect
    .poll(() => server.events.some((e) => e.file === 'src/use.ts'))
    .toBe(true)
  await server.settle()
  expect(
    server.events.slice(seen).filter((e) => e.file === 'src/use.ts'),
  ).toEqual([{ event: 'change', file: 'src/use.ts' }])
  release()
  await held
  await expect.poll(served).toBe(true)
})

describe('Vite dev: a nested package.json removed', () => {
  test('the importer becomes a server fn at the removal, in the client and in SSR', async () => {
    const server = await startDevServer({
      files: {
        ...startRequestFiles,
        'package.json': packageJson('./src/lib/builder.ts'),
        'src/lib/builder.ts': builder,
        'src/section/package.json': JSON.stringify({
          private: true,
          type: 'module',
          imports: { '#lib': './plain.ts' },
        }),
        'src/section/plain.ts': plain,
        'src/section/a.ts': importer,
      },
    })
    expect(await server.transform('/src/section/a.ts')).toContain(
      'MARK_HANDLER',
    )
    const before = await server.import('/src/section/a.ts')
    expect(await before.fn()).toBe('MARK_HANDLER')
    await server.edit({ 'src/section/package.json': null })
    expect(await server.transform('/src/section/a.ts')).not.toContain(
      'MARK_HANDLER',
    )
    const { fn } = await server.import('/src/section/a.ts')
    expect(await callServerFn(server, fn)).toBe('MARK_HANDLER')
  })
})

describe('file-event bursts still reach the modules that read the files', () => {
  const files = {
    'src/b/index.ts': plain,
    'src/a.ts': `import { base } from './b'
export const fn = base.handler(async () => 'MARK_HANDLER')
`,
    'src/entry.ts': `import { fn } from './a'\n;(globalThis as any).fn = fn\n`,
  }
  const others = (content: string | null) =>
    Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`src/other/o${i}.ts`, content]),
    )

  test('Vite: a burst of adds, then of removals', async () => {
    const server = await startDevServer({ files })
    expect(await server.transform('/src/a.ts')).toContain('MARK_HANDLER')
    await server.edit({
      ...others(`export const o = 1\n`),
      'src/b.ts': builder,
    })
    expect(await server.transform('/src/a.ts')).not.toContain('MARK_HANDLER')
    await server.edit({ ...others(null), 'src/b.ts': null })
    expect(await server.transform('/src/a.ts')).toContain('MARK_HANDLER')
  })

  test('Rsbuild: a burst of adds, then of removals', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout: 20_000,
      files,
    })
    const output = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(await output()).toContain('MARK_HANDLER')
    await server.edit({
      ...others(`export const o = 1\n`),
      'src/b.ts': builder,
    })
    expect(await output()).not.toContain('MARK_HANDLER')
    await server.edit({ ...others(null), 'src/b.ts': null })
    expect(await output()).toContain('MARK_HANDLER')
  })
})

// `./b.v2` first finds `b.v2/index.ts`; `b.v2.ts` takes it when it appears
// (a name with a dot, as `./b` above). Main serves the old resolution until
// a restart.
test('Vite: a file created beside a dotted folder takes its resolution', async () => {
  const server = await startDevServer({
    files: {
      'src/b.v2/index.ts': plain,
      'src/a.ts': `import { base } from './b.v2'
export const fn = base.handler(async () => 'MARK_HANDLER')
`,
    },
  })
  expect(await server.transform('/src/a.ts')).toContain('MARK_HANDLER')
  await server.edit({ 'src/b.v2.ts': builder })
  expect(await server.transform('/src/a.ts')).not.toContain('MARK_HANDLER')
})

describe('a file turned into a folder', () => {
  const files = {
    'src/b.ts': builder,
    'src/b/index.ts': plain,
    'src/a.ts': `import { base } from './b'
export const fn = base.handler(async () => 'MARK_HANDLER')
`,
    'src/entry.ts': `import { fn } from './a'\n;(globalThis as any).fn = fn\n`,
  }

  test('Vite: the importer compiles against the folder once the file is deleted', async () => {
    const server = await startDevServer({ files })
    for (const environment of ['client', 'ssr']) {
      expect(await server.transform('/src/a.ts', environment)).not.toContain(
        'MARK_HANDLER',
      )
    }
    await server.edit({ 'src/b.ts': null })
    for (const environment of ['client', 'ssr']) {
      const code = await server.transform('/src/a.ts', environment)
      expect(code).toContain('MARK_HANDLER')
      expect(code).not.toMatch(/\/src\/b\.ts/)
    }
  })

  test('Vite: the importer compiles against an external fallback once the file is deleted', async () => {
    const server = await startDevServer({
      plugins: [
        {
          name: 'test:prefer-local',
          enforce: 'pre',
          resolveId(source) {
            if (source !== './kit') {
              return undefined
            }
            const local = path.join(this.environment.config.root, 'src/kit.ts')
            return existsSync(local)
              ? local
              : { id: 'acme-kit', external: true }
          },
        },
      ],
      files: {
        'src/kit.ts': builder,
        'src/a.ts': `import { base } from './kit'
export const fn = base.handler(async () => 'MARK_HANDLER')
`,
        'src/entry.ts': files['src/entry.ts'],
      },
    })
    for (const environment of ['client', 'ssr']) {
      expect(await server.transform('/src/a.ts', environment)).not.toContain(
        'MARK_HANDLER',
      )
    }
    await server.edit({ 'src/kit.ts': null })
    for (const environment of ['client', 'ssr']) {
      expect(await server.transform('/src/a.ts', environment)).toContain(
        'MARK_HANDLER',
      )
    }
  })

  test('Rsbuild: the importer compiles against the folder once the file is deleted', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout: 20_000,
      files,
    })
    const output = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(await output()).not.toContain('MARK_HANDLER')
    await server.edit({ 'src/b.ts': null })
    expect(await output()).toContain('MARK_HANDLER')
  })
})

describe('Vite dev: a removed import nothing replaces yet', () => {
  // A module whose compile read a removed file is built again at the removal
  // and once a file satisfies its import again; a file that satisfies nothing
  // sends nothing.
  const marked = `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_PRIVATE'
`
  const allowed = (mark: string) => `export const secret = () => '${mark}'\n`
  const clientSent = async (
    server: Awaited<ReturnType<typeof startDevServer>>,
    files: Record<string, string | null>,
  ) =>
    (await server.edit(files))
      .filter((m) => m.environment === 'client' && m.type !== 'custom')
      .map((m) => `${m.type} ${m.paths.join(' ')}`)
  const unrelated = { 'src/other.ts': `export const other = 1\n` }
  const refetch = async (
    server: Awaited<ReturnType<typeof startDevServer>>,
  ) => {
    await server.load('/src/page.ts').catch(() => {})
    await server.idle()
  }

  test('an import only a server fn handler reads: the removal updates the module, a file created meanwhile sends nothing, its return updates the module', async () => {
    const server = await startDevServer({
      files: {
        'src/left.ts': `export const tag = 'MARK_left'\n`,
        'src/page.ts': `import { createServerFn } from '@tanstack/react-start'
import { tag } from './left'
export const fn = createServerFn().handler(async () => tag)
`,
      },
    })
    await server.load('/src/page.ts')
    await server.idle()
    expect(await clientSent(server, { 'src/left.ts': null })).not.toEqual([])
    await refetch(server)
    expect(await clientSent(server, unrelated)).toEqual([])
    expect(
      await clientSent(server, {
        'src/left.ts': `export const tag = 'MARK_back'\n`,
      }),
    ).not.toEqual([])
  })

  const startMocked = (
    spec: string,
    resolveId?: (root: string, specifier: string) => string | null | undefined,
    files: Record<string, string> = {},
  ) =>
    startDevServer({
      start: { importProtection: { behavior: 'mock' } },
      plugins: resolveId
        ? [
            {
              name: 'test:app-resolver',
              enforce: 'pre',
              resolveId(specifier: string) {
                return resolveId(this.environment.config.root, specifier)
              },
            },
          ]
        : [],
      files: {
        'src/lib.ts': marked,
        'src/page.ts': `import { secret } from '${spec}'
export function read() { return secret() }
`,
        ...files,
      },
    })
  const clientCode = async (
    server: Awaited<ReturnType<typeof startDevServer>>,
  ) => Object.values(await server.load('/src/page.ts')).join('\n')

  test.each([
    ['the file back', './lib', undefined, 'src/lib.ts'],
    [
      'a fallback in another directory created',
      'app-choice',
      (root: string, specifier: string) => {
        if (specifier !== 'app-choice') {
          return undefined
        }
        const lib = path.join(root, 'src/lib.ts')
        const alt = path.join(root, 'elsewhere/public.ts')
        return existsSync(lib) ? lib : existsSync(alt) ? alt : null
      },
      'elsewhere/public.ts',
    ],
    [
      'the file back, with a resolver that still names the removed file',
      'app-choice',
      (root: string, specifier: string) =>
        specifier === 'app-choice' ? path.join(root, 'src/lib.ts') : undefined,
      'src/lib.ts',
    ],
  ] as const)(
    'a mocked import: a file created meanwhile sends nothing; %s updates the module, which serves it',
    async (_, spec, resolveId, recovery) => {
      const server = await startMocked(spec, resolveId)
      expect(await clientCode(server)).not.toContain('MARK_PRIVATE')
      await server.idle()
      await server.edit({ 'src/lib.ts': null })
      expect(await clientSent(server, unrelated)).toEqual([])
      await refetch(server)
      expect(
        await clientSent(server, { [recovery]: allowed('MARK_PUBLIC') }),
      ).not.toEqual([])
      expect(await clientCode(server)).toContain('MARK_PUBLIC')
    },
  )

  test('two specifiers of the removed file: a file created meanwhile sends nothing; the last one finding a file updates the module, which serves both', async () => {
    const server = await startMocked(
      'shared-one',
      (root, specifier) => {
        if (specifier !== 'shared-one' && specifier !== 'shared-two') {
          return undefined
        }
        const lib = path.join(root, 'src/lib.ts')
        if (existsSync(lib)) {
          return lib
        }
        const next = path.join(
          root,
          specifier === 'shared-one' ? 'src/one.ts' : 'src/two.ts',
        )
        return existsSync(next) ? next : null
      },
      {
        'src/one.ts': allowed('MARK_ONE'),
        'src/page.ts': `import { secret as a } from 'shared-one'
import { secret as b } from 'shared-two'
export function read() { return a() + b() }
`,
      },
    )
    expect(await clientCode(server)).not.toContain('MARK_PRIVATE')
    await server.idle()
    await server.edit({ 'src/lib.ts': null })
    expect(await clientSent(server, unrelated)).toEqual([])
    await refetch(server)
    expect(
      await clientSent(server, { 'src/two.ts': allowed('MARK_TWO') }),
    ).not.toEqual([])
    const code = await clientCode(server)
    expect(code).toContain('MARK_ONE')
    expect(code).toContain('MARK_TWO')
  })
})

describe('Rsbuild dev: a removed import nothing replaces yet', () => {
  const importerFiles = (specifier: string) => ({
    'src/a.ts': `import { base } from '${specifier}'
export const fn = base.handler(async () => 'MARK_HANDLER')
`,
    'src/entry.ts': `import { fn } from './a'\n;(globalThis as any).fn = fn\n`,
  })

  test('the file back as a plain object: the handler comes back', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout: 20_000,
      files: { 'src/lib.ts': builder, ...importerFiles('./lib') },
    })
    const output = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(await output()).not.toContain('MARK_HANDLER')
    await server.edit({ 'src/lib.ts': null })
    await server.edit({ 'src/lib.ts': plain })
    expect(await output()).toContain('MARK_HANDLER')
  })

  test('a fallback in another directory created: the handler comes back', async () => {
    const aliasFallback: RsbuildPlugin = {
      name: 'test:alias-fallback',
      setup(api) {
        api.modifyRspackConfig((config) => {
          const root = api.context.rootPath
          config.resolve.alias = {
            ...(config.resolve.alias as Record<string, string>),
            'app-choice': [
              path.join(root, 'src/lib.ts'),
              path.join(root, 'elsewhere/lib.ts'),
            ],
          }
        })
      },
    }
    const server = await startRsbuildStartDevServer({
      compileTimeout: 20_000,
      config: { plugins: [aliasFallback] },
      files: { 'src/lib.ts': builder, ...importerFiles('app-choice') },
    })
    const output = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(await output()).not.toContain('MARK_HANDLER')
    await server.edit({ 'src/lib.ts': null })
    await server.edit({ 'elsewhere/lib.ts': plain })
    expect(await output()).toContain('MARK_HANDLER')
  })
})

describe('a route that stops being the router constructor while the generator fails', () => {
  const route = `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/a')({ component: () => null })
`
  const foreign = `import { createServerFn } from '@tanstack/react-start'
export const Route = () => createServerFn()
`
  const consumer = `import { Route } from './routes/a'
export const via = (Route as any)().handler(async () => 'MARK_VIA')
`
  test('Vite: an importer of its Route is compiled from what the file now holds', async () => {
    const server = await startDevServer({
      files: { 'src/routes/a.tsx': route, 'src/consumer.ts': consumer },
    })
    expect(await server.transform('/src/consumer.ts')).toContain('MARK_VIA')
    await server.write({ 'src/routes/broken.tsx': 'export const Route = (' })
    await server.settle()
    await server.write({ 'src/routes/a.tsx': foreign })
    await server.settle()
    expect(await server.transform('/src/consumer.ts')).not.toContain('MARK_VIA')
  })
})

describe('differing input texts in dev', () => {
  const route = `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_V1</p> })
`
  const app = {
    'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({})
`,
    'src/routes/index.tsx': route,
  }
  /**
   * Dates the route file a minute back, outside the dev read window, after the
   * server stops watching it (a file event would evict its plan).
   */
  const saveLongAgo = async (server: {
    root: string
    vite: { watcher: { unwatch: (file: string) => unknown } }
  }) => {
    const file = path.join(server.root, 'src/routes/index.tsx')
    await server.vite.watcher.unwatch(file)
    const old = new Date(Date.now() - 60_000)
    await utimes(file, old, old)
  }
  const aboutRoute = (server: { root: string }) =>
    ({
      severity: 'warning',
      file: 'src/routes/index.tsx',
      root: server.root,
    }) as const

  test('a plugin that only the route module goes through is reported', async () => {
    const server = await startDevServer({
      files: app,
      plugins: [
        {
          name: 'anchored-load-plugin',
          load(id: string) {
            return /routes\/index\.tsx$/.test(id)
              ? route.replace('MARK_V1', 'MARK_REWRITTEN')
              : null
          },
        },
      ],
    })
    await saveLongAgo(server)
    await server.load('/src/routes/index.tsx')
    expect(
      findDiagnostics(server.diagnostics, aboutRoute(server)).length,
    ).toBeGreaterThan(0)
  })

  test.each([
    ['just saved: not reported', false, 0],
    ['saved long before the route module was read: reported', true, 1],
  ])(
    'a chunk compiled from another text than its route module, the file %s',
    async (_, backdated, expected) => {
      const server = await startDevServer({ files: app })
      await saveLongAgo(server)
      const file = path.join(server.root, 'src/routes/index.tsx')
      await server.transform('/src/routes/index.tsx')
      await writeFile(file, route.replace('MARK_V1', 'MARK_V2'))
      if (backdated) {
        const old = new Date(Date.now() - 60_000)
        await utimes(file, old, old)
      }
      await server.load('/src/routes/index.tsx')
      if (expected === 0) {
        expectNoDiagnostic(server.diagnostics, aboutRoute(server))
      } else {
        expect(
          findDiagnostics(server.diagnostics, aboutRoute(server)),
        ).toHaveLength(expected)
      }
    },
  )
})
