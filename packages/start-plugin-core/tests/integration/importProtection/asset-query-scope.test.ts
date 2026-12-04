/**
 * The file rule judges the denied file wherever it lives; the scope is about
 * importers (SPEC J6.7). `excludeFiles` skips the file rule and the marker.
 */
import { fileURLToPath } from 'node:url'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import {
  rejection,
  reportedViolations,
  violationRecorder,
} from '../../importProtection/start-apps'
import {
  clientResult,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import { importersIn } from './hosts'
import {
  CANARY,
  app,
  buildApp,
  canaryOf,
  clientViolations,
  eagerGlob,
  emittedCanaries,
  exposing,
  importProtection,
  readTexts,
  staticImport,
  textFile,
  timeout,
  toText,
} from './asset-query-app'
import type { Files } from './asset-query-app'
import type { StartBundler } from '../../build-harness'
import type { Plugin } from 'vite'

const secretsIn = (dir: string) => ({
  [`${dir}/s.server.ts`]: `export const s = '${CANARY}'\n`,
})
const plainGlob = (pattern: string) =>
  `const modules = import.meta.glob('${pattern}', { eager: true });\n${exposing('Object.values(modules).map(toText)')}`
const template = (prefix: string, suffix: string) =>
  `${toText}(globalThis as any).texts = async (name = 's') => [toText(await import(\`${prefix}\${name}${suffix}\`))]\n`

const expectMockedAndReported = async (
  bundler: StartBundler,
  entry: string,
  files: Files,
  options?: Record<string, unknown>,
) => {
  const result = await buildApp(bundler, entry, files, {
    ...importProtection,
    ...options,
  })
  expect(await emittedCanaries(result.client.outDir)).toEqual([])
  // (no import of it is read: the file's own violation, SPEC J6.6)
  expect(importersIn(result, 'client')).toEqual(Object.keys(files))
}

const viteRows: Array<[string, string, Files, Record<string, unknown>?]> = [
  [
    'a denied file outside the source directory, glob ?raw',
    eagerGlob('../lib/*.server.ts', '?raw'),
    secretsIn('lib'),
  ],
  [
    'a denied file outside the source directory, plain glob',
    plainGlob('../lib/*.server.ts'),
    secretsIn('lib'),
  ],
  [
    'a denied file `exclude` matches, plain glob',
    plainGlob('./gen/*.server.ts'),
    secretsIn('src/gen'),
    { exclude: ['src/gen/**'] },
  ],
  [
    'a denied JSON file, plain glob',
    plainGlob('./*.server.json'),
    { 'src/a.server.json': `{"a":"${CANARY}"}` },
  ],
  ['a denied text file, plain glob', plainGlob('./*.server.txt'), textFile],
  [
    'a denied YAML file, plain glob with a ?url',
    eagerGlob('./*.server.yaml', '?url'),
    { 'src/a.server.yaml': `a: ${CANARY}\n` },
  ],
]

const rsbuildRows: Array<[string, string, Files, Record<string, unknown>?]> = [
  [
    'a denied file outside the source directory, template ?raw',
    template('../lib/', '.server.ts?raw'),
    secretsIn('lib'),
  ],
  [
    'a denied file outside the source directory, plain template',
    template('../lib/', '.server.ts'),
    secretsIn('lib'),
  ],
  [
    'a denied file `exclude` matches, plain template',
    template('./gen/', '.server.ts'),
    secretsIn('src/gen'),
    { exclude: ['src/gen/**'] },
  ],
  [
    'a denied text file, new URL',
    exposing(`[new URL('./notes.server.txt', import.meta.url).href]`),
    textFile,
  ],
  // Rspack types it `asset/resource`.
  [
    'a denied script, new URL',
    exposing(`[new URL('./s.server.ts', import.meta.url).href]`),
    secretsIn('src'),
  ],
  // No code, whatever its type: its name is all a rule reads (SPEC J6.7).
  [
    'a denied SQL file, new URL',
    exposing(`[new URL('./notes.server.sql', import.meta.url).href]`),
    { 'src/notes.server.sql': CANARY },
  ],
]

describe('vite', () => {
  test.each(viteRows)(
    'build: %s is mocked and reported',
    async (_name, entry, files, options) => {
      await expectMockedAndReported('vite', entry, files, options)
    },
  )

  test.each(viteRows)(
    'dev: %s is mocked and reported',
    async (_name, entry, files, options) => {
      const recorder = violationRecorder({ ...importProtection, ...options })
      const server = await startDevServer({
        browser: true,
        start: { importProtection: recorder.importProtection },
        files: app(entry, files),
      })
      const { result } = await runViteClient(
        server,
        '/src/router.ts',
        readTexts,
      )
      await server.idle()
      expect(result).toMatch(/./)
      expect(result).not.toContain(CANARY)
      expect(clientViolations(recorder)).toBeGreaterThan(0)
    },
  )
})

// A denied file Vite loads in its own language (a stylesheet, JSON) gets an
// empty module of that language, and its violation is the load's: a glob
// that leaves the file unused still loaded it.
describe('vite build of a denied stylesheet or JSON file', () => {
  const css = { 'src/a.server.css': `.a{content:"${CANARY}"}\n` }
  const cssGlob = `import.meta.glob('./*.server.css', { eager: true })\n${exposing('[]')}`

  test('a stylesheet glob is mocked and reported', async () => {
    await expectMockedAndReported('vite', cssGlob, css)
  })

  test('a stylesheet glob fails the error behaviour naming the file', async () => {
    const error = await rejection(
      buildApp('vite', cssGlob, css, { behavior: 'error' }),
    )
    expect(importersIn(error, 'client')).toEqual(['src/a.server.css'])
  })

  test('an eager JSON glob whose modules go unused is reported', async () => {
    await expectMockedAndReported(
      'vite',
      `import.meta.glob('./*.server.json', { eager: true })\n${exposing('[]')}`,
      { 'src/a.server.json': `{"a":"${CANARY}"}` },
    )
  })
})

describe('rsbuild', () => {
  test.each(rsbuildRows)(
    'build: %s is mocked and reported',
    async (_name, entry, files, options) => {
      await expectMockedAndReported('rsbuild', entry, files, options)
    },
  )

  test.each(rsbuildRows)(
    'dev: %s is mocked and reported',
    async (_name, entry, files, options) => {
      const recorder = violationRecorder({ ...importProtection, ...options })
      const server = await startRsbuildStartDevServer({
        compileTimeout: timeout,
        browser: true,
        hmr: false,
        files: app(entry, files),
        start: { importProtection: recorder.importProtection },
      })
      const { result } = await captureDiagnostics(() =>
        clientResult(server, readTexts),
      )
      expect(result).toMatch(/./)
      expect(result).not.toContain(CANARY)
      expect(clientViolations(recorder)).toBeGreaterThan(0)
    },
  )
})

describe.each<[StartBundler, string, Files, boolean]>([
  ['vite', viteRows[3]![1], viteRows[3]![2], false],
  ['vite', viteRows[1]![1], viteRows[1]![2], false],
  ['rsbuild', rsbuildRows[3]![1], rsbuildRows[3]![2], true],
  ['rsbuild', rsbuildRows[5]![1], rsbuildRows[5]![2], true],
  ['rsbuild', rsbuildRows[1]![1], rsbuildRows[1]![2], false],
])('%s build verdicts', (bundler, entry, files, url) => {
  test('the error behaviour fails the build naming the denied file', async () => {
    const error = await rejection(
      buildApp(bundler, entry, files, { behavior: 'error' }),
    )
    expect(importersIn(error, 'client')).toEqual(Object.keys(files))
  })

  // (a URL is never opened: no bundler tells which module it came from, SPEC J6.7)
  test.runIf(url)(
    'allowImport is not asked about a URL: the file stays empty',
    async () => {
      const result = await buildApp(bundler, entry, files, {
        ...importProtection,
        allowImport: () => true,
      })
      expect(await emittedCanaries(result.client.outDir)).toEqual([])
    },
  )
})

// A type the app makes an asset is no code either: judged by its name as
// a PNG is, and an import vouching for it lifts nothing (SPEC J6.7).
test.each(['model.server.glb', 'picture.server.png'])(
  'vite build: a denied %s of `assetsInclude` is mocked and reported, though `allowImport` allows its import',
  async (file) => {
    const result = await buildStart({
      bundler: 'vite',
      files: app(staticImport(`./${file}`), { [`src/${file}`]: CANARY }),
      entry: 'src/entry.ts',
      start: {
        importProtection: { ...importProtection, allowImport: () => true },
      },
      viteConfig: { assetsInclude: ['**/*.glb'] },
    })
    expect(await emittedCanaries(result.client.outDir)).toEqual([])
    expect(importersIn(result, 'client')).toEqual(['src/entry.ts'])
  },
)

// Start mocks the denied file at its load; the late pass then compiles what a
// plugin makes of the mock, and must not judge the file again.
const yamlPlugin: Plugin = {
  name: 'yaml-text',
  transform(code, id) {
    if (id.endsWith('.yaml')) {
      return { code: `export default ${JSON.stringify(code)}\n`, map: null }
    }
    return undefined
  },
}

test.each([
  ['', []],
  [' made JavaScript by a plugin', [yamlPlugin]],
])(
  'vite build: a denied YAML file%s, plain glob, is mocked and reported once',
  async (_name, plugins) => {
    const result = await buildStart({
      bundler: 'vite',
      files: app(plainGlob('./*.server.yaml'), {
        'src/a.server.yaml': `a: ${CANARY}\n`,
      }),
      entry: 'src/entry.ts',
      start: { importProtection },
      viteConfig: { plugins },
    })
    expect(await emittedCanaries(result.client.outDir)).toEqual([])
    expect(clientViolations(result)).toBe(1)
    expect(reportedViolations(result)).toHaveLength(1)
  },
)

describe.each<StartBundler>(['vite', 'rsbuild'])('%s build', (bundler) => {
  const lib = {
    ...secretsIn('lib'),
    'lib/a.ts': `import { s } from './s.server'
export const read = () => s
`,
  }

  test('an importer outside the source directory gets the real module of a denied file outside it, unreported', async () => {
    const result = await buildApp(
      bundler,
      `import { read } from '../lib/a'
;(globalThis as any).read = read
`,
      lib,
      { behavior: 'error' },
    )
    expect(await emittedCanaries(result.client.outDir)).not.toEqual([])
  })

  test('an importer in the scope next to it gets the mock and is reported; the other keeps the real module', async () => {
    const result = await buildApp(
      bundler,
      `import { read } from '../lib/a'
import { s } from '../lib/s.server'
;(globalThis as any).reads = [read, s]
`,
      lib,
    )
    expect(importersIn(result, 'client')).toEqual(['src/entry.ts'])
    expect(await emittedCanaries(result.client.outDir)).not.toEqual([])
  })

  test('a data file no rule denies keeps its text, unreported', async () => {
    const result = await buildApp(
      bundler,
      bundler === 'vite'
        ? plainGlob('./*.json')
        : exposing(`[new URL('./plain.txt', import.meta.url).href]`),
      { 'src/plain.json': `{"a":"${CANARY}"}`, 'src/plain.txt': CANARY },
    )
    expect(await emittedCanaries(result.client.outDir)).not.toEqual([])
    expect(clientViolations(result)).toBe(0)
  })

  // Not code: its bytes are never read for a marker, in the output pass too (SPEC J6.7).
  test('a data file whose bytes name the marker keeps them, unreported', async () => {
    const marked = (canary: string) =>
      `import '@tanstack/react-start/server-only'\n${canary}\n`
    const result = await buildApp(
      bundler,
      exposing(
        `[new URL('./query.sql', import.meta.url).href, new URL('./blob.bin', import.meta.url).href]`,
      ),
      {
        'src/query.sql': marked(canaryOf(1)),
        'src/blob.bin': marked(canaryOf(2)),
      },
    )
    for (const canary of [canaryOf(1), canaryOf(2)]) {
      expect(await emittedCanaries(result.client.outDir, canary)).not.toEqual(
        [],
      )
    }
    expect(clientViolations(result)).toBe(0)
  })
})

test("a dependency keeps its own file a rule denies: `excludeFiles: []` judges what an app's importers reach", async () => {
  const result = await buildApp(
    'vite',
    staticImport('dep'),
    {
      'node_modules/dep/package.json': `{"name":"dep","type":"module","exports":"./index.js"}`,
      'node_modules/dep/index.js': `export { s } from './own.server.js'\n`,
      'node_modules/dep/own.server.js': `export const s = '${CANARY}'\n`,
    },
    { ...importProtection, client: { excludeFiles: [] } },
  )
  expect(await emittedCanaries(result.client.outDir)).not.toEqual([])
  expect(clientViolations(result)).toBe(0)
})

test('a server keeps a client-only named file outside the source directory, and the build passes', async () => {
  const result = await buildApp(
    'vite',
    plainGlob('../lib/*.client.ts'),
    { 'lib/gui.client.ts': `export const s = '${CANARY}'\n` },
    { behavior: 'error' },
  )
  expect(await emittedCanaries(result.ssr.outDir)).not.toEqual([])
})

/** A plugin's own virtual assets, never files. */
const virtualAssets = (id: string, code: string) => ({
  name: 'virtual-asset',
  resolveId: (source: string) => (source === id ? id : null),
  load: (loaded: string) => (loaded === id ? code : null),
})

describe.each([
  ['virtual:app.css', `.x{content:"${CANARY}"}`],
  ['virtual:app.json', `{"a":"${CANARY}"}`],
])('a virtual asset %s loads', (id, code) => {
  test('in a build', async () => {
    const result = await buildStart({
      bundler: 'vite',
      files: app(staticImport(id), {}),
      entry: 'src/entry.ts',
      start: { importProtection },
      viteConfig: { plugins: [virtualAssets(id, code)] },
    })
    expect(clientViolations(result)).toBe(0)
  })

  test('on a dev server, the client first', async () => {
    const server = await startDevServer({
      browser: true,
      start: { importProtection },
      files: app(staticImport(id), {}),
      plugins: [virtualAssets(id, code)],
    })
    const { result } = await runViteClient(
      server,
      '/src/router.ts',
      'return (await globalThis.texts()).length',
    )
    expect(result).toBe(1)
  })
})

// An unread import of a denied file's bytes (a module outside the source
// directory): the module the client gets is its mock as that type of module
// takes it, which names no file of the build machine.
describe('rsbuild build, a denied file an unread import reaches as an asset', () => {
  /** Start's directory on the build machine (the harness links it). */
  const startDirectory = fileURLToPath(new URL('../../../', import.meta.url))
  test.each([
    {
      name: 'its text (`?raw`)',
      file: 'src/s.server.ts',
      reader: `// @ts-expect-error (an asset)
import value from '../src/s.server.ts?raw'
export { value }
`,
    },
    {
      name: 'its emitted file (an MDX file’s `new URL`)',
      file: 'src/notes.server.mdx',
      reader: `export const value = new URL('../src/notes.server.mdx', import.meta.url).href\n`,
    },
  ])('$name holds no path of the build machine', async ({ file, reader }) => {
    const result = await buildStart({
      bundler: 'rsbuild',
      files: app(
        `import { value } from '../lib/reader'\n${exposing('[value]')}`,
        { [file]: `export const s = '${CANARY}'\n`, 'lib/reader.ts': reader },
      ),
      entry: 'src/entry.ts',
      start: { importProtection },
    })
    expect(await emittedCanaries(result.client.outDir)).toEqual([])
    expect(await emittedCanaries(result.client.outDir, startDirectory)).toEqual(
      [],
    )
  })
})

// An exempt importer's read of a denied file's text or URL is an import the
// compiler does not read: the file gets its own verdict, the mock, reported as
// its own violation, while the importer's code import stays real (SPEC J6.7).
describe.each<StartBundler>(['vite', 'rsbuild'])(
  '%s build, an exempt importer',
  (bundler) => {
    const rows: Array<[string, string, Record<string, unknown>, boolean]> = [
      [
        'ignoreImporters',
        '?raw',
        { ignoreImporters: ['**/exempt/*.ts'] },
        true,
      ],
      ['exclude', '?raw', { exclude: ['src/exempt/**'] }, false],
      // (Rspack reads a script's `?url` as the script)
      ...(bundler === 'vite'
        ? [
            [
              'ignoreImporters',
              '?url',
              { ignoreImporters: ['**/exempt/*.ts'] },
              false,
            ] as [string, string, Record<string, unknown>, boolean],
          ]
        : []),
    ]
    test.each(rows)(
      '(%s): a %s of a denied file is mocked and reported',
      async (_name, query, options, beside) => {
        const result = await buildApp(
          bundler,
          `import { value, real } from './exempt/reader'\n${exposing('[value, real]')}`,
          {
            'src/s.server.ts': `export const s = '${CANARY}'\n`,
            'src/exempt/reader.ts': `// @ts-expect-error (an asset)
import value from '../s.server.ts${query}'
${beside ? `import { s as real } from '../s.server'` : `const real = ''`}
export { value, real }
`,
          },
          { ...importProtection, ...options },
        )
        // (the file's text, as the real module never prints it)
        const text = `export const s = '${CANARY}'`
        expect(await emittedCanaries(result.client.outDir, text)).toEqual([])
        expect((await emittedCanaries(result.client.outDir)).length > 0).toBe(
          beside,
        )
        expect(importersIn(result, 'client')).toEqual(['src/s.server.ts'])
      },
    )
  },
)
