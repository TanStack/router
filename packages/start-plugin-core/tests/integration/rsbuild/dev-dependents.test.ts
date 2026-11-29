// Rsbuild dev: an edit rebuilds the edited module and the modules compiled
// against facts it changed, nothing else; created, deleted and shadowing files
// reach their readers; a restart on the persistent cache compiles what changed.
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

const compileTimeout = 20_000

/** The `src/` modules the compiles since the last edit built, sorted. */
const builtAppModules = (server: { rebuilt: Array<string> }) =>
  server.rebuilt.filter((file) => file.startsWith('src/')).sort()

const plainBase = `export const base = {
  handler: (fn: () => Promise<string>) => fn,
}
`
const builderBase = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`
const handlerModule = (name: string, from: string) =>
  `import { base } from '${from}'
export const ${name} = base.handler(async () => 'MARK_${name.toUpperCase()}')
`
const clientCode = async (server: Pick<RsbuildDevServer, 'outputs'>) =>
  Object.values(await server.outputs('client')).join('\n')
// Eight importers, so that a handler module comes after its importer on the
// list of modules to build again.
const handlerNames = Array.from({ length: 8 }, (_, i) => `h${i}`)
const handlerApp = {
  'src/lib/base.ts': builderBase,
  ...Object.fromEntries(
    handlerNames.map((name) => [
      `src/${name}.ts`,
      handlerModule(name, './lib/base'),
    ]),
  ),
  'src/entry.ts': `${handlerNames.map((name) => `import { ${name} } from './${name}'`).join('\n')}
console.log(${handlerNames.join(', ')})
`,
}

describe('Rsbuild dev: what an edit rebuilds', () => {
  // Which modules, not how many times: Rspack's watcher sometimes compiles one save twice.
  test('an edit that changes no fact of a widely imported module builds that module only', async () => {
    const importers = Array.from({ length: 12 }, (_, i) => `m${i}`)
    const format = `export const format = (n: number) => '#' + n\n`
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: {
        'src/lib/format.ts': format,
        ...Object.fromEntries(
          importers.map((name, i) => [
            `src/${name}.ts`,
            `import { format } from './lib/format'
export const ${name} = () => format(${i})
`,
          ]),
        ),
        'src/entry.ts': `${importers.map((name) => `import { ${name} } from './${name}'`).join('\n')}
console.log(${importers.map((name) => `${name}()`).join(', ')})
`,
      },
    })
    expect(server.errors).toEqual([])
    await server.edit({ 'src/lib/format.ts': `${format}// a comment\n` })
    expect(server.errors).toEqual([])
    for (const environment of ['client', 'ssr']) {
      expect(
        new Set(
          server.rebuiltBy[environment]?.filter((file) =>
            file.startsWith('src/'),
          ),
        ),
      ).toEqual(new Set(['src/lib/format.ts']))
    }
  })

  test('an edit that makes an export a server fn builder compiles its users again, and nothing unrelated', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: {
        'src/lib/base.ts': plainBase,
        'src/lib/other.ts': `export const other = (n: number) => n + 1\n`,
        'src/a1.ts': handlerModule('a1', './lib/base'),
        'src/a2.ts': handlerModule('a2', './lib/base'),
        'src/u1.ts': `import { other } from './lib/other'\nexport const u1 = () => other(1)\n`,
        'src/u2.ts': `import { other } from './lib/other'\nexport const u2 = () => other(2)\n`,
        'src/entry.ts': `import { a1 } from './a1'
import { a2 } from './a2'
import { u1 } from './u1'
import { u2 } from './u2'
console.log(a1, a2, u1(), u2())
`,
      },
    })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).toContain('MARK_A1')
    await server.edit({ 'src/lib/base.ts': builderBase })
    expect(server.errors).toEqual([])
    const output = await clientCode(server)
    expect(output).not.toContain('MARK_A1')
    expect(output).not.toContain('MARK_A2')
    const built = builtAppModules(server)
    expect(built).toEqual(
      expect.arrayContaining(['src/a1.ts', 'src/a2.ts', 'src/lib/base.ts']),
    )
    expect(
      built.filter((file) => /^src\/(u1|u2|lib\/other)\.ts$/.test(file)),
    ).toEqual([])
  })

  test('a server fn handler module removed by its importer rebuild does not hang the compilation', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: handlerApp,
    })
    expect(server.errors).toEqual([])
    await server.edit({ 'src/lib/base.ts': plainBase })
    expect(server.errors).toEqual([])
    for (const name of handlerNames) {
      expect(await clientCode(server)).toContain(`MARK_${name.toUpperCase()}`)
    }
    await server.edit({ 'src/lib/base.ts': builderBase })
    expect(server.errors).toEqual([])
    for (const name of handlerNames) {
      expect(await clientCode(server)).not.toContain(
        `MARK_${name.toUpperCase()}`,
      )
    }
  })
})

describe('Rsbuild dev: files that appear and disappear', () => {
  test('a dependency deleted and created again with other facts compiles its importer again', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: {
        'src/lib/base.ts': builderBase,
        'src/a.ts': handlerModule('a', './lib/base'),
        'src/entry.ts': `import { a } from './a'\nconsole.log(a)\n`,
      },
    })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_A')
    await server.edit({ 'src/lib/base.ts': null })
    expect(server.errors).not.toEqual([])
    await server.edit({ 'src/lib/base.ts': plainBase })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).toContain('MARK_A')
  })

  // `src/lib.ts` comes before `src/lib/index.ts` for `./lib`.
  test('a created file that shadows a resolution compiles the importer again', async () => {
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      files: {
        'src/lib/index.ts': plainBase,
        'src/a.ts': handlerModule('a', './lib'),
        'src/entry.ts': `import { a } from './a'\nconsole.log(a)\n`,
      },
    })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).toContain('MARK_A')
    await server.edit({ 'src/lib.ts': builderBase })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_A')
  })
})

describe('Rsbuild dev restarted on its persistent cache', () => {
  const app = {
    'src/lib/base.ts': plainBase,
    'src/a.ts': handlerModule('a', './lib/base'),
    'src/entry.ts': `import { a } from './a'\nconsole.log(a)\n`,
  }
  const config = { performance: { buildCache: true } }

  test('compiles no app module when nothing changed meanwhile', async () => {
    const first = await startRsbuildStartDevServer({
      compileTimeout,
      config,
      files: app,
    })
    expect(first.errors).toEqual([])
    const server = await first.restart()
    expect(server.errors).toEqual([])
    expect(builtAppModules(server)).toEqual([])
  })

  test('compiles again a module whose import became a server fn builder meanwhile', async () => {
    const first = await startRsbuildStartDevServer({
      compileTimeout,
      config,
      files: app,
    })
    expect(first.errors).toEqual([])
    expect(await clientCode(first)).toContain('MARK_A')
    await first.stop()
    await writeFile(path.join(first.root, 'src/lib/base.ts'), builderBase)
    const server = await first.restart()
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_A')
  })

  // A package manager replaced the compiler in place (same loader path, same
  // app `package.json`) while the server was down.
  test.each([
    ['Rsbuild', config],
    [
      'an own Rspack',
      {
        tools: {
          rspack: {
            cache: {
              type: 'persistent' as const,
              version: 'own',
              storage: {
                type: 'filesystem' as const,
                directory: 'node_modules/.cache/own',
              },
            },
          },
        },
      },
    ],
  ])(
    'restores nothing the previous version of the compiler compiled, with %s cache',
    async (_, cacheConfig) => {
      const first = await startRsbuildStartDevServer({
        compileTimeout,
        config: cacheConfig,
        files: app,
      })
      expect(first.errors).toEqual([])
      await first.stop()
      const read = fs.readFileSync
      fs.readFileSync = ((file: fs.PathOrFileDescriptor, options?: never) =>
        String(file).endsWith('/router-utils/package.json')
          ? `${read(file, options)}\n`
          : read(file, options)) as typeof read
      syncBuiltinESMExports()
      try {
        const server = await first.restart()
        expect(server.errors).toEqual([])
        expect(builtAppModules(server)).toContain('src/a.ts')
      } finally {
        fs.readFileSync = read
        syncBuiltinESMExports()
      }
    },
  )

  test('follows an import that stopped and started being a server fn builder across restarts', async () => {
    let server = await startRsbuildStartDevServer({
      compileTimeout,
      config,
      files: { ...app, 'src/lib/base.ts': builderBase },
    })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_A')
    for (const [base, handlerInClient] of [
      [plainBase, true],
      [builderBase, false],
      [plainBase, true],
    ] as const) {
      await server.stop()
      await writeFile(path.join(server.root, 'src/lib/base.ts'), base)
      server = await server.restart()
      expect(server.errors).toEqual([])
      expect((await clientCode(server)).includes('MARK_A')).toBe(
        handlerInClient,
      )
    }
  })

  test('starts when compiling a restored module again removes another one it was to compile', async () => {
    const first = await startRsbuildStartDevServer({
      compileTimeout,
      config,
      files: handlerApp,
    })
    expect(first.errors).toEqual([])
    await first.stop()
    await writeFile(path.join(first.root, 'src/lib/base.ts'), plainBase)
    const server = await first.restart()
    expect(server.errors).toEqual([])
    const client = await clientCode(server)
    for (const name of handlerNames) {
      expect(client).toContain(`MARK_${name.toUpperCase()}`)
    }
  })

  test('compiles again a restored module when an edit changes its import', async () => {
    const first = await startRsbuildStartDevServer({
      compileTimeout,
      config,
      files: app,
    })
    expect(first.errors).toEqual([])
    const server = await first.restart()
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).toContain('MARK_A')
    await server.edit({ 'src/lib/base.ts': builderBase })
    expect(server.errors).toEqual([])
    expect(await clientCode(server)).not.toContain('MARK_A')
  })
})
