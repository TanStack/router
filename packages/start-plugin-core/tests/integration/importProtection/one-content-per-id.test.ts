/**
 * One content per module id (SPEC J6.6, J6.7, J6.11): an import the compiler reads in an exempt
 * importer gets the real module, and no other import changes what it gets; every other import of a
 * denied file shares its one module, the mock unless `allowImport` allows each import reaching it,
 * and imports of it that get different answers fail the build.
 */
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import vue from '@vitejs/plugin-vue'
import { pluginVue } from '@rsbuild/plugin-vue'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import {
  StartBuildError,
  callByIdExports,
  callByIdPrelude,
  requestsOfPrelude,
  startBundlers,
} from '../../build-harness'
import { buildStart } from '../../build-start'
import { appManifest, installPackage } from '../../package-layouts'
import { holdUntilCompiled } from './served-verdict-app'
import { emitsCanary, importersIn } from './hosts'
import type { StartBuild, StartBundler } from '../../build-harness'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { Plugin } from 'vite'

const denied = 'src/lib/db.server.ts'

/** The denied file: counts its evaluations (one real instance per environment). */
const deniedModule = `;(globalThis as any).loads = ((globalThis as any).loads ?? 0) + 1
export const secret = () => 'MARK_SECRET'
`

const text = `const text = (value: unknown) =>
  typeof value === 'string' && value.startsWith('MARK_') ? value : 'mock'
`

const plainImporter = (from: string) => `${text}import { secret } from '${from}'
export const read = () => text(secret())
`

/** A pattern import of `src/lib/*.server.ts` from a module `depth` below `src`. */
function patternImporter(bundler: StartBundler, depth: string): string {
  const reach =
    bundler === 'vite'
      ? `const modules = import.meta.glob('${depth}lib/*.server.ts', { eager: true }) as Record<string, any>
const all = () => Object.values(modules)
`
      : `const context = (import.meta as any).webpackContext('${depth}lib', { recursive: false, regExp: /\\.server\\.ts$/ })
const all = () => context.keys().map((key: string) => context(key))
`
  return `${text}${reach}export const read = () => all().map((m: any) => text(m.secret()))
`
}

const router = `import './entry'
export const getRouter = () => undefined
`

/** `src/entry.ts` exposing each module's `read` as `uses[name]`. */
function entryOf(modules: Record<string, string>): string {
  const names = Object.keys(modules)
  return `${names.map((name) => `import { read as ${name} } from '${modules[name]}'`).join('\n')}
;(globalThis as any).uses = { ${names.join(', ')} }
`
}

const readScript = `const values = {}
for (const [name, use] of Object.entries(globalThis.uses)) {
  try {
    values[name] = use()
  } catch {
    values[name] = 'throws'
  }
}
return { values, loads: globalThis.loads ?? 0 }`

interface Outcome {
  failed: boolean
  values?: Record<string, unknown>
  loads?: number
  reported?: Array<string>
  problems?: Array<string>
  errors?: Array<string>
}

async function outcomeOf(build: () => Promise<StartBuild>): Promise<Outcome> {
  try {
    const built = await build()
    const { result } = await built.client.run(readScript)
    const { values, loads } = result as {
      values: Record<string, unknown>
      loads: number
    }
    return {
      failed: false,
      values,
      loads,
      reported: importersIn(built, 'client'),
      problems: problems(built.diagnostics).map(({ severity }) => severity),
    }
  } catch (error) {
    if (!(error instanceof StartBuildError)) {
      throw error
    }
    return {
      failed: true,
      errors: problems(error.diagnostics)
        .filter(({ severity }) => severity === 'error')
        .map(({ text }) => text),
    }
  }
}

const options = (
  extra: ImportProtectionOptions = {},
): ImportProtectionOptions => ({
  behavior: 'mock',
  mockAccess: 'off',
  ...extra,
})

const build = (
  bundler: StartBundler,
  files: Record<string, string>,
  importProtection: ImportProtectionOptions,
  extra: { plugins?: Array<Plugin> } = {},
) =>
  outcomeOf(() =>
    buildStart({
      bundler,
      files: { ...files, 'src/router.ts': router },
      entry: 'src/entry.ts',
      ...(extra.plugins && { viteConfig: { plugins: extra.plugins } }),
      start: { importProtection },
    }),
  )

describe.each(startBundlers)('%s build', (bundler) => {
  // Row A.
  test('an exempt plain importer and a checked pattern importer: the exempt one gets the real module, the pattern its mock and one report, one real instance', async () => {
    expect(
      await build(
        bundler,
        {
          [denied]: deniedModule,
          'src/exempt/plain.ts': plainImporter('../lib/db.server'),
          'src/glob.ts': patternImporter(bundler, './'),
          'src/entry.ts': entryOf({
            plain: './exempt/plain',
            glob: './glob',
          }),
        },
        options({ ignoreImporters: ['src/exempt/**'] }),
      ),
    ).toEqual({
      failed: false,
      values: { plain: 'MARK_SECRET', glob: ['mock'] },
      loads: 1,
      reported: ['src/glob.ts'],
      problems: ['warning'],
    })
  })

  // Row B.
  test.for(['plain', 'pattern'] as const)(
    'two exempt importers, a plain one and a pattern one, the %s one compiled first: the plain one gets the real module, the pattern one its mock with a warning',
    async (first) => {
      const files = {
        [denied]: deniedModule,
        'src/exempt/plain.ts': plainImporter('../lib/db.server'),
        'src/exempt/glob.ts': patternImporter(bundler, '../'),
        'src/entry.ts': entryOf({
          plain: './exempt/plain',
          glob: './exempt/glob',
        }),
      }
      expect(
        await build(
          bundler,
          files,
          options({ ignoreImporters: ['src/exempt/**'] }),
          bundler === 'vite'
            ? {
                plugins:
                  first === 'plain'
                    ? holdUntilCompiled(`/${denied}`, '/src/exempt/plain.ts')
                    : holdUntilCompiled('/src/exempt/plain.ts', denied),
              }
            : {},
        ),
      ).toEqual({
        failed: false,
        values: { plain: 'MARK_SECRET', glob: ['mock'] },
        loads: 1,
        reported: [],
        problems: ['warning'],
      })
    },
  )

  // Row C.
  test('allowImport allows one of two checked importers: it gets the real module, the other its mock, one real instance with an exempt importer', async () => {
    expect(
      await build(
        bundler,
        {
          [denied]: deniedModule,
          'src/exempt/plain.ts': plainImporter('../lib/db.server'),
          'src/app/a.ts': plainImporter('../lib/db.server'),
          'src/app/b.ts': plainImporter('../lib/db.server'),
          'src/entry.ts': entryOf({
            exempt: './exempt/plain',
            a: './app/a',
            b: './app/b',
          }),
        },
        options({
          ignoreImporters: ['src/exempt/**'],
          allowImport: (info) => info.importer.endsWith('/src/app/a.ts'),
        }),
      ),
    ).toEqual({
      failed: false,
      values: { exempt: 'MARK_SECRET', a: 'MARK_SECRET', b: 'mock' },
      loads: 1,
      reported: ['src/app/b.ts'],
      problems: ['warning'],
    })
  })

  // Row D.
  describe('a marked package module behind its own barrel', () => {
    const lib = installPackage('npm', {
      name: 'audit-lib',
      declaration: 'peer',
      files: {
        'index.js': `export { secret } from './secret.js'\n`,
        'secret.js': `import '@tanstack/react-start/server-only'
globalThis.loads = (globalThis.loads ?? 0) + 1
export const secret = () => 'MARK_SECRET'
`,
      },
    })
    const files = {
      ...lib.files,
      'src/entry.ts': `${text}import { secret } from '${lib.importAs}'
;(globalThis as any).uses = { lib: () => text(secret()) }
`,
    }
    const outcome = (importProtection: ImportProtectionOptions) =>
      outcomeOf(() =>
        buildStart({
          bundler,
          files: { ...files, 'src/router.ts': router },
          symlinks: lib.symlinks,
          packageJson: appManifest([lib]),
          entry: 'src/entry.ts',
          start: { importProtection },
        }),
      )

    test('the mock, reported at the barrel', async () => {
      expect(await outcome(options())).toMatchObject({
        failed: false,
        values: { lib: 'mock' },
        loads: 0,
        reported: [expect.stringContaining('audit-lib/index.js')],
      })
    })

    test('allowImport allows the barrel: the real module, once, nothing reported', async () => {
      const asked: Array<string> = []
      expect(
        await outcome(
          options({
            allowImport: (info) => {
              asked.push(info.importer)
              return true
            },
          }),
        ),
      ).toMatchObject({
        failed: false,
        values: { lib: 'MARK_SECRET' },
        loads: 1,
        reported: [],
      })
      expect(asked.some((importer) => importer.endsWith('secret.js'))).toBe(
        false,
      )
    })
  })

  // Row P.
  test('a flag written by hand in a checked importer is no exemption: the mock, reported', async () => {
    expect(
      await build(
        bundler,
        {
          [denied]: deniedModule,
          'src/lib/marked.ts': `import '@tanstack/react-start/server-only'\n${deniedModule}`,
          'src/app/all.ts': plainImporter('../lib/db.server.ts?tss-real'),
          'src/app/file.ts': plainImporter('../lib/db.server.ts?tss-real=file'),
          'src/app/marked.ts': plainImporter('../lib/marked.ts?tss-real'),
          'src/entry.ts': entryOf({
            all: './app/all',
            file: './app/file',
            marked: './app/marked',
          }),
        },
        options(),
      ),
    ).toEqual({
      failed: false,
      values: { all: 'mock', file: 'mock', marked: 'mock' },
      loads: 0,
      reported: ['src/app/all.ts', 'src/app/file.ts', 'src/app/marked.ts'],
      problems: ['warning', 'warning', 'warning'],
    })
  })

  // Row P: `allowImport` on the file rule never lifts a marker the import's plan sees.
  test('allowImport answering for the file rule only: a file the rule and its marker deny stays mocked', async () => {
    const asked: Array<string> = []
    expect(
      await build(
        bundler,
        {
          [denied]: `import '@tanstack/react-start/server-only'\n${deniedModule}`,
          'src/app/a.ts': plainImporter('../lib/db.server'),
          'src/entry.ts': entryOf({ a: './app/a' }),
        },
        options({
          allowImport: (info) => {
            asked.push(info.type)
            return info.type === 'file'
          },
        }),
      ),
    ).toMatchObject({
      failed: false,
      values: { a: 'mock' },
      loads: 0,
      reported: ['src/app/a.ts'],
    })
    expect(asked).not.toContain('file')
  })

  // Row Q.
  test('an importer outside include: a file outside it too is real and one instance beside an exempt importer; a marked one is the mock, reported', async () => {
    expect(
      await build(
        bundler,
        {
          'src/lib2/plain.server.ts': deniedModule,
          'src/lib2/marked.ts': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_MARKED'
`,
          'src/outside/q.ts': plainImporter('../lib2/plain.server'),
          'src/outside/m.ts': plainImporter('../lib2/marked'),
          'src/exempt/e.ts': plainImporter('../lib2/plain.server'),
          'src/app/entry-part.ts': `export {}\n`,
          'src/entry.ts': entryOf({
            q: './outside/q',
            m: './outside/m',
            e: './exempt/e',
          }),
        },
        options({
          include: ['src/app/**', 'src/entry.ts', 'src/router.ts'],
          ignoreImporters: ['src/exempt/**'],
        }),
      ),
    ).toMatchObject({
      failed: false,
      values: { q: 'MARK_SECRET', m: 'mock', e: 'MARK_SECRET' },
      loads: 1,
      reported: ['src/outside/m.ts'],
    })
  })

  // Row R.
  describe('the importers of one shared module', () => {
    const files = {
      [denied]: deniedModule,
      'src/exempt/plain.ts': plainImporter('../lib/db.server'),
      'src/a/glob.ts': patternImporter(bundler, '../'),
      'src/b/glob.ts': patternImporter(bundler, '../'),
      'src/entry.ts': entryOf({
        exempt: './exempt/plain',
        a: './a/glob',
        b: './b/glob',
      }),
    }
    const shared = (allowImport: ImportProtectionOptions['allowImport']) =>
      options({ ignoreImporters: ['src/exempt/**'], allowImport })

    test('every importer denied: the mock, each reported', async () => {
      expect(
        await build(
          bundler,
          files,
          shared(() => false),
        ),
      ).toEqual({
        failed: false,
        values: { exempt: 'MARK_SECRET', a: ['mock'], b: ['mock'] },
        loads: 1,
        reported: ['src/a/glob.ts', 'src/b/glob.ts'],
        problems: ['warning', 'warning'],
      })
    })

    test('every importer allowed: the real module, one instance with the exempt importer, asked with each importing module', async () => {
      const asked: Array<string> = []
      expect(
        await build(
          bundler,
          files,
          shared((info) => {
            asked.push(info.importer)
            return true
          }),
        ),
      ).toEqual({
        failed: false,
        values: {
          exempt: 'MARK_SECRET',
          a: ['MARK_SECRET'],
          b: ['MARK_SECRET'],
        },
        loads: 1,
        reported: [],
        problems: [],
      })
      expect(
        [...new Set(asked)].map((i) => i.slice(i.indexOf('/src/'))).sort(),
      ).toEqual(['/src/a/glob.ts', '/src/b/glob.ts'])
    })

    test.for(['mock', 'error'] as const)(
      'one allowed, one denied: the %s build fails, naming the file',
      async (behavior) => {
        const outcome = await build(bundler, files, {
          ...shared((info) => info.importer.endsWith('/src/a/glob.ts')),
          behavior,
        })
        expect(outcome).toMatchObject({
          failed: true,
          errors: expect.arrayContaining([expect.stringContaining(denied)]),
        })
      },
    )
  })
})

// Row R, both compile orders on Vite.
test.for(['first', 'last'] as const)(
  'vite build: one allowed and one denied importer of a shared module, the allowed one compiled %s: the build fails, naming the file',
  async (order) => {
    const files = {
      [denied]: deniedModule,
      'src/a/glob.ts': patternImporter('vite', '../'),
      'src/b/glob.ts': patternImporter('vite', '../'),
      'src/entry.ts': entryOf({ a: './a/glob', b: './b/glob' }),
    }
    const outcome = await build(
      'vite',
      files,
      options({
        allowImport: (info) => info.importer.endsWith('/src/a/glob.ts'),
      }),
      {
        plugins:
          order === 'first'
            ? holdUntilCompiled('/src/b/glob.ts', '/src/a/glob.ts')
            : holdUntilCompiled('/src/a/glob.ts', '/src/b/glob.ts'),
      },
    )
    expect(outcome).toMatchObject({
      failed: true,
      errors: expect.arrayContaining([expect.stringContaining(denied)]),
    })
  },
)

// Row F.
describe('rsbuild build, persistent cache', () => {
  const files = {
    [denied]: deniedModule,
    'src/glob.ts': patternImporter('rsbuild', './'),
    'src/entry.ts': entryOf({ glob: './glob' }),
    'src/router.ts': router,
  }
  test.for([
    [false, true],
    [true, false],
  ] as const)(
    'allowImport answering %s, then %s: the warm build equals the cold one',
    async ([before, after]) => {
      let allow = before
      const start = {
        importProtection: options({ allowImport: () => allow }),
      }
      const cold = await buildStart({
        bundler: 'rsbuild',
        rsbuildConfig: { performance: { buildCache: true } },
        files,
        entry: 'src/entry.ts',
        start,
      })
      const read = async (b: StartBuild) =>
        ((await b.client.run(readScript)).result as { values: unknown }).values
      expect(await read(cold)).toEqual({
        glob: [before ? 'MARK_SECRET' : 'mock'],
      })
      allow = after
      const warm = await cold.rebuild({})
      expect({
        values: await read(warm),
        errors: problems(warm.diagnostics).filter(
          (p) => p.severity === 'error',
        ),
      }).toEqual({
        values: { glob: [after ? 'MARK_SECRET' : 'mock'] },
        errors: [],
      })
    },
  )

  // Row R2 (ip-design-confirm6-astra.md): the warm and the cold build of the same sources and callback agree.
  test('four shared modules reached through each other: warm and cold builds both succeed, A and C mocked, B and D real', async () => {
    const shared = (name: string, reaches?: string) =>
      `export const value = () => 'MARK_${name}'
${
  reaches
    ? `const context = (import.meta as any).webpackContext('./', { recursive: false, regExp: /^\\.\\/${reaches}\\.server\\.ts$/ })
export const reached = () => context.keys().map((key: string) => context(key).value())
`
    : ''
}`
    const holder = (name: string) =>
      `const context = (import.meta as any).webpackContext('../lib', { recursive: false, regExp: /^\\.\\/${name}\\.server\\.ts$/ })
export const read = () => context.keys().map((key: string) => String(context(key).value()))
`
    const appFiles = {
      'src/lib/a.server.ts': shared('A', 'c'),
      'src/lib/b.server.ts': shared('B', 'c'),
      'src/lib/c.server.ts': shared('C', 'd'),
      'src/lib/d.server.ts': shared('D'),
      'src/h/a.ts': holder('a'),
      'src/h/b.ts': holder('b'),
      'src/h/d.ts': holder('d'),
      'src/entry.ts': entryOf({ a: './h/a', b: './h/b', d: './h/d' }),
      'src/router.ts': router,
    }
    let grant: (importer: string) => boolean = (importer) =>
      importer.endsWith('/src/h/a.ts')
    const start = {
      importProtection: options({
        allowImport: (info) => grant(info.importer),
      }),
    }
    const second = (importer: string) =>
      importer.endsWith('/src/h/b.ts') ||
      importer.endsWith('/src/h/d.ts') ||
      importer.endsWith('/src/lib/a.server.ts')
    const real = (b: StartBuild) =>
      ['A', 'B', 'C', 'D'].filter(
        (name) => b.client.where(`MARK_${name}`) !== 'nowhere',
      )
    const seeded = await buildStart({
      bundler: 'rsbuild',
      rsbuildConfig: { performance: { buildCache: true } },
      files: appFiles,
      entry: 'src/entry.ts',
      start,
    })
    expect(real(seeded)).toEqual(['A'])
    grant = second
    const warm = await seeded.rebuild({})
    const cold = await buildStart({
      bundler: 'rsbuild',
      files: appFiles,
      entry: 'src/entry.ts',
      start,
    })
    expect({ warm: real(warm), cold: real(cold) }).toEqual({
      warm: ['B', 'D'],
      cold: ['B', 'D'],
    })
  })
})

// Row K: a file's text, URL or data is denied by its name, or by a server-only marker its text mentions.
describe.each(startBundlers)('%s build, bytes', (bundler) => {
  const CANARY = 'CANARY_K_BYTES'
  const escaped = `import '@tanstack/react-start/server\\u002donly'
export const s = '${CANARY}'
`
  const textBuild = (
    files: Record<string, string>,
    importProtection: ImportProtectionOptions = options(),
  ) =>
    buildStart({
      bundler,
      files: { ...files, 'src/router.ts': router },
      entry: 'src/entry.ts',
      start: { importProtection },
    })

  test.for([
    ['a script naming the marker with an escape', 'src/esc.ts', escaped],
    // (Rsbuild's late pass parses a `.md` file's `?raw` as JavaScript: a limit of its own)
    ...(bundler === 'vite'
      ? ([
          [
            'a document that only mentions the marker',
            'src/notes.md',
            `Never import "@tanstack/react-start/server-only" here.\n${CANARY}\n`,
          ],
        ] as const)
      : []),
  ] as const)(
    '%s, ?raw: none of its bytes, reported',
    async ([, file, code]) => {
      const built = await textBuild({
        [file]: code,
        'src/entry.ts': `import t from './${file.slice(4)}?raw'\nexport const m = t\n`,
      })
      expect({
        emits: await emitsCanary(built.client.outDir, CANARY),
        reported: importersIn(built, 'client'),
      }).toEqual({ emits: false, reported: ['src/entry.ts'] })
    },
  )

  test('an unmarked file, ?raw: its text', async () => {
    const built = await textBuild({
      'src/plain.ts': `export const s = '${CANARY}'\n`,
      'src/entry.ts': `import t from './plain.ts?raw'\nexport const m = t\n`,
    })
    expect(await emitsCanary(built.client.outDir, CANARY)).toBe(true)
  })

  test('allowImport allows the importing module of a ?raw: its text, not reported', async () => {
    const built = await textBuild(
      {
        'src/esc.ts': escaped,
        'src/entry.ts': `import t from './esc.ts?raw'\nexport const m = t\n`,
      },
      options({
        allowImport: (info) => info.importer.endsWith('/src/entry.ts'),
      }),
    )
    expect({
      emits: await emitsCanary(built.client.outDir, CANARY),
      reported: importersIn(built, 'client'),
    }).toEqual({ emits: true, reported: [] })
  })
})

test('vite build: a URL of a denied file is empty and reported, and allowImport is not asked', async () => {
  const CANARY = 'CANARY_K_URL'
  const asked: Array<string> = []
  const built = await buildStart({
    bundler: 'vite',
    files: {
      'src/esc.ts': `import '@tanstack/react-start/server\\u002donly'\nexport const s = '${CANARY}'\n`,
      'src/entry.ts': `import u from './esc.ts?url'\nexport const m = u\n`,
      'src/router.ts': router,
    },
    entry: 'src/entry.ts',
    start: {
      importProtection: options({
        allowImport: (info) => {
          asked.push(info.resolved ?? info.specifier)
          return true
        },
      }),
    },
  })
  expect({
    emits: await emitsCanary(built.client.outDir, CANARY),
    reported: importersIn(built, 'client'),
    asked: asked.filter((a) => a.includes('esc.ts')),
  }).toEqual({ emits: false, reported: ['src/entry.ts'], asked: [] })
})

// Row H: a denied SFC an exempt importer imports.
describe.each(startBundlers)('%s build, a denied Vue SFC', (bundler) => {
  const sfc = `<script lang="ts">
export const secret = () => 'MARK_SFC'
export default { name: 'Secret' }
</script>
<template><b>secret</b></template>
<style>
.mark-style-one { color: rgb(1, 2, 3); }
</style>
<style>
.mark-style-two { color: rgb(4, 5, 6); }
</style>
`
  test('an exempt importer gets its real script block, a checked importer its mock, and its styles ship once', async () => {
    const built = await buildStart({
      bundler,
      framework: 'vue',
      files: {
        'src/Secret.server.vue': sfc,
        'src/exempt/use.ts': `${text}import { secret } from '../Secret.server.vue'
export const read = () => text(secret())
`,
        'src/app/use.ts': `${text}import { secret } from '../Secret.server.vue'
export const read = () => text(secret())
`,
        'src/entry.ts': entryOf({
          exempt: './exempt/use',
          checked: './app/use',
        }),
        'src/router.ts': router,
        ...(bundler === 'rsbuild' && {
          'src/server.ts': `export { default } from '@tanstack/vue-start/server-entry'\n`,
        }),
      },
      entry: 'src/entry.ts',
      ...(bundler === 'vite'
        ? { viteConfig: { plugins: [vue()] } }
        : { rsbuildConfig: { plugins: [pluginVue()] } }),
      start: {
        importProtection: options({ ignoreImporters: ['src/exempt/**'] }),
      },
    })
    const { result } = await built.client.run(readScript)
    const css = await cssOf(built.client.outDir)
    expect({
      values: (result as { values: unknown }).values,
      reported: importersIn(built, 'client'),
      styles: [
        css.split('mark-style-one').length - 1,
        css.split('mark-style-two').length - 1,
      ],
    }).toEqual({
      values: { exempt: 'MARK_SFC', checked: 'mock' },
      reported: ['src/app/use.ts'],
      styles: [1, 1],
    })
  })
})

/** Every stylesheet of an output directory, joined. */
async function cssOf(dir: string): Promise<string> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const texts = await Promise.all(
    entries
      .filter((e) => e.isFile() && e.name.endsWith('.css'))
      .map((e) => readFile(path.join(e.parentPath, e.name), 'utf8')),
  )
  return texts.join('\n')
}

// Row N: exempt and allowed imports in project paths with `!` and `#` (Vite builds no app under a
// `#` path, Rsbuild none under a `!` one).
const projectPathRow = (bundler: StartBundler, dir: string) => async () => {
  const outcome = await outcomeOf(() =>
    buildStart({
      bundler,
      prefix: `.start-build-harness-${bundler}-${dir}-`,
      files: {
        [denied]: deniedModule,
        'src/exempt/plain.ts': plainImporter('../lib/db.server'),
        'src/app/a.ts': plainImporter('../lib/db.server'),
        'src/entry.ts': entryOf({ exempt: './exempt/plain', a: './app/a' }),
        'src/router.ts': router,
      },
      entry: 'src/entry.ts',
      start: {
        importProtection: options({
          ignoreImporters: ['src/exempt/**'],
          allowImport: (info) => info.importer.endsWith('/src/app/a.ts'),
        }),
      },
    }),
  )
  expect(outcome).toMatchObject({
    failed: false,
    values: { exempt: 'MARK_SECRET', a: 'MARK_SECRET' },
    loads: 1,
  })
}

test(
  'vite build, a project path with a!b: the exempt and the allowed importer get the real module, once',
  projectPathRow('vite', 'a!b'),
)

test(
  'rsbuild build, a project path with C# project #2: the exempt and the allowed importer get the real module, once',
  projectPathRow('rsbuild', 'C# project #2'),
)

// Round-2 review rows (ip-impl-review-astra.md, ip-impl-review-gemini.md).

/** Every file of an output directory, by its path relative to it. */
async function outputFiles(dir: string): Promise<Record<string, Buffer>> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  const out: Record<string, Buffer> = {}
  for (const e of entries.filter((entry) => entry.isFile())) {
    const file = path.join(e.parentPath, e.name)
    out[path.relative(dir, file)] = await readFile(file)
  }
  return out
}

// Astra 1: the output pass judges an emitted asset's name by its original file and its bytes by what it emits.
describe('vite build, an asset another plugin emits', () => {
  const emitting = (originalFileName: string, source: string): Plugin => ({
    name: 'emit-summary',
    applyToEnvironment: (environment) => environment.name === 'client',
    buildStart() {
      this.emitFile({
        type: 'asset',
        fileName: 'summary.txt',
        originalFileName,
        source,
      })
    },
  })
  const emitted = async (plugin: Plugin, files: Record<string, string>) => {
    const built = await buildStart({
      bundler: 'vite',
      files: {
        ...files,
        'src/entry.ts': `export const m = 1\n`,
        'src/router.ts': router,
      },
      entry: 'src/entry.ts',
      viteConfig: { plugins: [plugin] },
      start: { importProtection: options() },
    })
    return (await outputFiles(built.client.outDir))['summary.txt']?.toString()
  }

  test('text that names no marker, emitted for a marked document: the text', async () => {
    expect(
      await emitted(emitting('src/notes.mdx', 'public summary'), {
        'src/notes.mdx': `import '@tanstack/react-start/server-only'\n\nCANARY_A1\n`,
      }),
    ).toBe('public summary')
  })

  test('text that names the marker, emitted for an unmarked document: none of it', async () => {
    expect(
      await emitted(
        emitting(
          'src/notes.mdx',
          `import '@tanstack/react-start/server-only'\nCANARY_A1\n`,
        ),
        { 'src/notes.mdx': `public notes\n` },
      ),
    ).toBe('')
  })
})

// Astra 2, Neon: a denied image's URL is an empty file, never the mock's code.
describe.each(startBundlers)('%s build, a URL of a denied image', (bundler) => {
  // (a PNG signature and a canary: the file's own bytes)
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('CANARY_A2_IMAGE'),
  ])
  test.for([
    ['an import', `import u from './secret.server.png'\nexport const m = u\n`],
    [
      'new URL',
      `export const m = new URL('./secret.server.png', import.meta.url).href\n`,
    ],
  ] as const)('%s: the emitted image is empty', async ([, entry]) => {
    const built = await buildStart({
      bundler,
      files: {
        'src/secret.server.png': png as unknown as string,
        'src/entry.ts': entry,
        'src/router.ts': router,
      },
      entry: 'src/entry.ts',
      ...(bundler === 'vite'
        ? { viteConfig: { build: { assetsInlineLimit: 0 } } }
        : { rsbuildConfig: { output: { dataUriLimit: 0 } } }),
      start: { importProtection: options() },
    })
    const files = await outputFiles(built.client.outDir)
    expect({
      nonEmptyImages: Object.entries(files)
        .filter(([name, bytes]) => name.endsWith('.png') && bytes.length > 0)
        .map(([name]) => name),
      canary: await emitsCanary(built.client.outDir, 'CANARY_A2_IMAGE'),
    }).toEqual({ nonEmptyImages: [], canary: false })
  })
})

// Astra 5: a script's `?inline` is its code, which allowImport may allow.
describe.each(startBundlers)('%s build, ?inline of a script', (bundler) => {
  test('allowImport allows the checked importer: the real module, asked', async () => {
    const asked: Array<string> = []
    expect(
      await build(
        bundler,
        {
          [denied]: deniedModule,
          'src/app/a.ts': plainImporter('../lib/db.server.ts?inline'),
          'src/entry.ts': entryOf({ a: './app/a' }),
        },
        options({
          allowImport: (info) => {
            asked.push(info.importer)
            return true
          },
        }),
      ),
    ).toMatchObject({ failed: false, values: { a: 'MARK_SECRET' } })
    expect(asked.some((importer) => importer.endsWith('/src/app/a.ts'))).toBe(
      true,
    )
  })
})

// Astra 7: the check reads what the output keeps: two answers no output module holds fail nothing.
test('vite build: an allowed and a denied pattern importer behind an unused export of a side-effect-free app: the build succeeds', async () => {
  const outcome = await outcomeOf(() =>
    buildStart({
      bundler: 'vite',
      files: {
        [denied]: deniedModule,
        'src/a/glob.ts': patternImporter('vite', '../'),
        'src/b/glob.ts': patternImporter('vite', '../'),
        'src/barrel.ts': `export { read as a } from './a/glob'
export { read as b } from './b/glob'
export const other = () => 'other'
`,
        'src/entry.ts': `import { other } from './barrel'
;(globalThis as any).uses = { other }
`,
        'src/router.ts': router,
      },
      entry: 'src/entry.ts',
      sideEffects: false,
      start: {
        importProtection: options({
          allowImport: (info) => info.importer.endsWith('/src/a/glob.ts'),
        }),
      },
    }),
  )
  expect(outcome).toMatchObject({ failed: false, values: { other: 'other' } })
})

// Neon (host seams): a vouched module's map names its file, not the id that vouched for it.
test('vite build: the source map of an exempt importer’s real module names the file', async () => {
  const built = await buildStart({
    bundler: 'vite',
    sourcemap: true,
    files: {
      [denied]: deniedModule,
      'src/exempt/plain.ts': plainImporter('../lib/db.server'),
      'src/entry.ts': entryOf({ plain: './exempt/plain' }),
      'src/router.ts': router,
    },
    entry: 'src/entry.ts',
    start: {
      importProtection: options({ ignoreImporters: ['src/exempt/**'] }),
    },
  })
  const files = await outputFiles(built.client.outDir)
  const sources = Object.entries(files)
    .filter(([name]) => name.endsWith('.map'))
    .flatMap(
      ([, bytes]) =>
        (JSON.parse(bytes.toString()) as { sources: Array<string> }).sources,
    )
  expect(sources.some((s) => s.endsWith('lib/db.server.ts'))).toBe(true)
  expect(sources.filter((s) => s.includes('tss-real'))).toEqual([])
})

// Neon (URLs): a vouched module's text or URL of its own file is the file as it is by itself.
describe.each(startBundlers)(
  '%s build, a vouched module’s own text and URL',
  (bundler) => {
    // (Rsbuild serves a script's `?url` as its code)
    test.for(
      bundler === 'vite' ? (['raw', 'url'] as const) : (['raw'] as const),
    )('?%s of its own file: none of its bytes', async (query) => {
      const built = await buildStart({
        bundler,
        files: {
          'src/lib/self.server.ts': `// CANARY_SELF_BYTES
import own from './self.server.ts?${query}'
export const secret = () => 'MARK_SECRET'
export const ownBytes = own
`,
          'src/exempt/plain.ts': `import { secret, ownBytes } from '../lib/self.server'
export const read = () => [secret(), typeof ownBytes]
`,
          'src/entry.ts': entryOf({ plain: './exempt/plain' }),
          'src/router.ts': router,
        },
        entry: 'src/entry.ts',
        start: {
          importProtection: options({ ignoreImporters: ['src/exempt/**'] }),
        },
      })
      expect(await emitsCanary(built.client.outDir, 'CANARY_SELF_BYTES')).toBe(
        false,
      )
    })
  },
)

// Neon (flags): a flag written by hand is no exemption in an importer outside `include`, a `!` in its path too.
test('vite build: an importer outside include writing the flag on a path with a!b: the mock, reported', async () => {
  expect(
    await build(
      'vite',
      {
        'src/a!b/marked.ts': `import '@tanstack/react-start/server-only'\n${deniedModule}`,
        'src/outside/q.ts': plainImporter('../a!b/marked.ts?tss-real'),
        'src/app/part.ts': `export {}\n`,
        'src/entry.ts': entryOf({ q: './outside/q' }),
      },
      options({ include: ['src/app/**', 'src/entry.ts', 'src/router.ts'] }),
    ),
  ).toMatchObject({
    failed: false,
    values: { q: 'mock' },
    loads: 0,
    reported: ['src/outside/q.ts'],
  })
})

// Row O (v2, v3 §107; Astra 3): imports Rsbuild rewrites.
describe('rsbuild build, imports the bundler rewrites', () => {
  // (the rewrite is the bundler's: the marked member is the file as it is by itself, KNOWN-BUGS)
  test('source.transformImport with one marked member of two, from an exempt importer: the other member real, the marked one its mock, a warning', async () => {
    const outcome = await outcomeOf(() =>
      buildStart({
        bundler: 'rsbuild',
        files: {
          'node_modules/ui-lib/package.json': JSON.stringify({
            name: 'ui-lib',
            type: 'module',
            exports: { '.': './index.js', './*': './*.js' },
          }),
          'node_modules/ui-lib/index.js': `export { plain } from './plain.js'
export { secret } from './secret.js'
`,
          'node_modules/ui-lib/plain.js': `export const plain = () => 'MARK_PLAIN'\n`,
          'node_modules/ui-lib/secret.js': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_SECRET'
`,
          'src/exempt/use.ts': `${text}import { plain, secret } from 'ui-lib'
export const read = () => [text(plain()), text(secret())]
`,
          'src/entry.ts': entryOf({ use: './exempt/use' }),
          'src/router.ts': router,
        },
        entry: 'src/entry.ts',
        rsbuildConfig: {
          source: {
            transformImport: [
              {
                libraryName: 'ui-lib',
                customName: 'ui-lib/{{ member }}',
                transformToDefaultImport: false,
              },
            ],
          },
        },
        start: {
          importProtection: options({ ignoreImporters: ['src/exempt/**'] }),
        },
      }),
    )
    expect(outcome).toEqual({
      failed: false,
      values: { use: ['MARK_PLAIN', 'mock'] },
      loads: 0,
      reported: [],
      problems: ['warning'],
    })
  })

  test('an inline loader of a marked module: the exempt and the allowed importer get its output', async () => {
    const via = `../loaders/upper.cjs!../lib/marked`
    expect(
      await build(
        'rsbuild',
        {
          'src/loaders/upper.cjs': `module.exports = function (source) {
  return source.replace(/MARK_plain/g, 'MARK_UPPER')
}
`,
          'src/lib/marked.ts': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_plain'
`,
          'src/exempt/use.ts': plainImporter(via),
          'src/app/use.ts': plainImporter(via),
          'src/entry.ts': entryOf({
            exempt: './exempt/use',
            allowed: './app/use',
          }),
        },
        options({
          ignoreImporters: ['src/exempt/**'],
          allowImport: () => true,
        }),
      ),
    ).toMatchObject({
      failed: false,
      values: { exempt: 'MARK_UPPER', allowed: 'MARK_UPPER' },
    })
  })
})

// Row I (v1, v2, v3 §107; Neon probe 3): a server fn in a file an exempt importer vouches for.
describe.each(startBundlers)(
  '%s build, a server fn in a denied file',
  (bundler) => {
    test('the client calls it through an exempt importer beside an unread pattern import; the server answers by its id', async () => {
      const built = await buildStart({
        bundler,
        files: {
          'src/lib/fns.server.ts': `import { createServerFn } from '@tanstack/react-start'
export const fn = createServerFn().handler(async () => 'MARK_FN')
`,
          'src/exempt/use.ts': `export { fn } from '../lib/fns.server'\n`,
          'src/client-entry.ts': `${
            bundler === 'vite'
              ? `const modules = import.meta.glob('./lib/*.server.ts', { eager: true })`
              : `const context = (import.meta as any).webpackContext('./lib', { recursive: false, regExp: /\\.server\\.ts$/ })
const modules = context.keys().map((key: string) => context(key))`
          }
export const globbed = () => Object.keys(modules).length
export { fn } from './exempt/use'
`,
          'src/ssr-entry.ts': `export { fn } from './lib/fns.server'
${callByIdExports}`,
        },
        entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
        start: {
          importProtection: options({ ignoreImporters: ['src/exempt/**'] }),
        },
      })
      const url = (
        await built.client.run(`${requestsOfPrelude}
return (await requestsOf(entry.fn))[0]?.url`)
      ).result as string
      const { result } = await built.ssr.run(`${callByIdPrelude}
try {
  return await callById(serverFnId(${JSON.stringify(url)}))
} catch (error) {
  return 'rejected: ' + String(error?.message ?? error)
}`)
      expect(result).toBe('MARK_FN')
    })
  },
)

// Neon (host seams): Vite loads a vouched module's own file, and a watch build rebuilds it on an edit.
test('vite build --watch: an edit of a denied file reaches its exempt importer’s real module', async () => {
  const built = await buildStart({
    bundler: 'vite',
    files: {
      [denied]: deniedModule,
      'src/exempt/plain.ts': plainImporter('../lib/db.server'),
      'src/entry.ts': entryOf({ plain: './exempt/plain' }),
      'src/router.ts': router,
    },
    entry: 'src/entry.ts',
    watchEdits: {
      [denied]: deniedModule.replace('MARK_SECRET', 'MARK_EDITED'),
    },
    start: {
      importProtection: options({ ignoreImporters: ['src/exempt/**'] }),
    },
  })
  const { result } = await built.client.run(readScript)
  expect((result as { values: unknown }).values).toEqual({
    plain: 'MARK_EDITED',
  })
})

// Neon (dedupeKey): one importer's literal and pattern import of a file are two questions when their rules differ.
test('vite build: allowImport allowing a specifier rule only: the literal import real, the same importer’s pattern import of the file its mock', async () => {
  expect(
    await outcomeOf(() =>
      buildStart({
        bundler: 'vite',
        files: {
          [denied]: deniedModule,
          'src/app/a.ts': `${text}import { secret } from 'src/lib/db.server.ts'
const modules = import.meta.glob('../lib/*.server.ts', { eager: true }) as Record<string, any>
export const literal = () => text(secret())
export const glob = () => Object.values(modules).map((m: any) => text(m.secret()))
`,
          'src/entry.ts': `import { literal, glob } from './app/a'
;(globalThis as any).uses = { literal, glob }
`,
          'src/router.ts': router,
        },
        entry: 'src/entry.ts',
        viteConfig: {
          resolve: { alias: [{ find: /^src\//, replacement: '/src/' }] },
        },
        start: {
          importProtection: options({
            client: { specifiers: ['src/lib/db.server.ts'] },
            allowImport: (info) => info.type === 'specifier',
          }),
        },
      }),
    ),
  ).toMatchObject({
    failed: false,
    values: { literal: 'MARK_SECRET', glob: ['mock'] },
  })
})
