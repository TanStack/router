// Main bug: these forms emit a denied file's text in a mock-mode client build, unreported (KNOWN-BUGS.md); the rows of
// the last table are fixed (KNOWN-BUGS J6), and the two `?inline` forms are pinned. The stylesheet `url()` rows at the
// end: Vite reports, Rsbuild's missing report is pinned.
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rejection } from '../../importProtection/start-apps'
import { emitsCanary, importersIn } from './hosts'
import type { RsbuildConfig } from '@rsbuild/core'

const CANARY = 'CANARY_DENIED_TEXT'

const secrets = `export const s = '${CANARY}'\n`

/** Rsbuild reads an `.mdx` file's `?raw` as an app's rule says. */
const mdxAssetRules: RsbuildConfig = {
  tools: {
    rspack: {
      module: {
        rules: [
          { test: /\.mdx$/, resourceQuery: /^\?raw$/, type: 'asset/source' },
        ],
      },
    },
  },
}

const router = `import './entry'
export const getRouter = () => undefined
`

async function mockedAndReported(
  bundler: 'vite' | 'rsbuild',
  _name: string,
  entry: string,
  files: Record<string, string>,
  rsbuildConfig?: RsbuildConfig,
) {
  const result = await buildStart({
    bundler,
    files: { ...files, 'src/entry.ts': entry, 'src/router.ts': router },
    entry: 'src/entry.ts',
    rsbuildConfig,
    start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
  })
  expect(await emitsCanary(result.client.outDir)).toBe(false)
  // a file Vite reads from disk past every import is reported at the module
  // naming it (`new URL`); one no import of which is read, as its own
  // violation (SPEC J6.6)
  expect(importersIn(result, 'client')).toEqual(
    entry.includes('new URL(') ? ['src/entry.ts'] : Object.keys(files),
  )
}

test.fails.each<['vite' | 'rsbuild', string, string, Record<string, string>]>([
  [
    'vite',
    'a clean ?worker importing a denied file',
    `import W from './w.ts?worker'\nexport const m = new W()\n`,
    {
      'src/secrets.server.ts': secrets,
      'src/w.ts': `import { s } from './secrets.server'\npostMessage(s)\n`,
    },
  ],
])('%s build: %s is mocked and reported', mockedAndReported)

// Vite inlines `?inline` inside `new URL(…, import.meta.url)` and a stylesheet's `url()` without asking a plugin
// (`assetsInlineLimit` is not read for it), a denied file included (KNOWN-BUGS.md).
test.fails.each<[string, Record<string, string>]>([
  [
    'new URL of ?inline',
    {
      'src/entry.ts': `export const m = new URL('./secrets.server.svg?inline', import.meta.url).href\n`,
    },
  ],
  [
    "a stylesheet's url() of ?inline",
    {
      'src/entry.ts': `import './style.css'\nexport const m = 1\n`,
      'src/style.css': `body { background: url('./secrets.server.svg?inline'); }\n`,
    },
  ],
])(
  'vite build: %s of a denied file emits none of its bytes',
  async (_, files) => {
    const result = await buildStart({
      bundler: 'vite',
      files: {
        ...files,
        'src/secrets.server.svg': `<svg xmlns="http://www.w3.org/2000/svg"><text>${CANARY}</text></svg>`,
        'src/router.ts': router,
      },
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
    })
    expect(await emitsCanary(result.client.outDir)).toBe(false)
  },
)

test.each<
  ['vite' | 'rsbuild', string, string, Record<string, string>, RsbuildConfig?]
>([
  [
    'vite',
    'a marked file of no language, ?raw,',
    `import t from './S.mdx?raw'\nexport const m = t\n`,
    {
      'src/S.mdx': `import '@tanstack/react-start/server-only'\n\n${CANARY}\n`,
    },
  ],
  [
    'vite',
    'a marked file of no language, ?url,',
    `import t from './S.mdx?url'\nexport const m = t\n`,
    {
      'src/S.mdx': `import '@tanstack/react-start/server-only'\n\n${CANARY}\n`,
    },
  ],
  [
    'rsbuild',
    'a marked file of no language, ?raw,',
    `import t from './S.mdx?raw'\nexport const m = t\n`,
    {
      'src/S.mdx': `import '@tanstack/react-start/server-only'\n\n${CANARY}\n`,
    },
    mdxAssetRules,
  ],
  [
    'vite',
    'a marked file that does not parse, ?raw,',
    `import t from './bad.ts?raw'\nexport const m = t\n`,
    {
      'src/bad.ts': `import '@tanstack/react-start/server-only'\nconst = {{ ${CANARY}\n`,
    },
  ],
  [
    'rsbuild',
    'a denied JSON file, plain webpackContext,',
    `const c = (import.meta as any).webpackContext('./', { recursive: false, regExp: /server\\.json$/ });
;(globalThis as any).m = c.keys().map((k: string) => c(k))
`,
    { 'src/a.server.json': `{"a":"${CANARY}"}` },
  ],
  // (a file Vite reads from disk past every import; small enough to inline)
  [
    'vite',
    'a denied file, new URL,',
    `export const m = new URL('./secrets.server.ts', import.meta.url).href\n`,
    { 'src/secrets.server.ts': secrets },
  ],
  [
    'vite',
    'a marked file, new URL,',
    `export const m = new URL('./marked.ts', import.meta.url).href\n`,
    {
      'src/marked.ts': `import '@tanstack/react-start/server-only'\n${secrets}`,
    },
  ],
])('%s build: %s is mocked and reported', mockedAndReported)

test('vite build: a denied file, new URL, fails an error-mode build at its importer', async () => {
  const error = await rejection(
    buildStart({
      bundler: 'vite',
      files: {
        'src/secrets.server.ts': secrets,
        'src/entry.ts': `export const m = new URL('./secrets.server.ts', import.meta.url).href\n`,
        'src/router.ts': router,
      },
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'error' } },
    }),
  )
  expect(importersIn(error, 'client')).toEqual(['src/entry.ts'])
})

// A stylesheet's `url()` of a denied file: the file is its own violation (SPEC J6.6). Rsbuild's CSS loader runs the
// file's module at build time (`importModule`), in no chunk, and the build reports the mocks of its chunks: the mock
// is inlined unreported (KNOWN-BUGS.md).
const stylesheetUrl = async (
  bundler: 'vite' | 'rsbuild',
  viteConfig?: Record<string, unknown>,
) => {
  const result = await buildStart({
    bundler,
    files: {
      'src/entry.ts': `import './style.css'\nexport const m = 1\n`,
      'src/style.css': `body { background: url('./secrets.server.svg'); }\n`,
      'src/secrets.server.svg': `<svg xmlns="http://www.w3.org/2000/svg"><text>${CANARY}</text></svg>`,
      'src/router.ts': router,
    },
    entry: 'src/entry.ts',
    viteConfig,
    start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
  })
  expect(await emitsCanary(result.client.outDir)).toBe(false)
  expect(importersIn(result, 'client')).toEqual(['src/secrets.server.svg'])
}
test("vite build: a stylesheet's url() of a denied file is mocked and reported", () =>
  stylesheetUrl('vite'))
test("vite build: a stylesheet's url() of a denied file is mocked and reported when a later plugin sets the inline limit", () =>
  stylesheetUrl('vite', {
    plugins: [
      {
        name: 'later-inline-limit',
        configEnvironment: (name: string) =>
          name === 'client'
            ? { build: { assetsInlineLimit: 100_000 } }
            : undefined,
      },
    ],
  }))

// Start's inline rule keeps Vite's own: a Git LFS pointer is never inlined, whatever the app's limit.
test('vite build: a Git LFS pointer under a numeric inline limit is emitted as a file', async () => {
  const result = await buildStart({
    bundler: 'vite',
    files: {
      'src/image.png': `version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 12345\n`,
      'src/entry.ts': `import u from './image.png'\nexport const m = u\n`,
      'src/router.ts': router,
    },
    entry: 'src/entry.ts',
    viteConfig: { build: { assetsInlineLimit: 2048 } },
  })
  const files = await readdir(result.client.outDir, { recursive: true })
  expect(files.filter((file) => file.endsWith('.png'))).toHaveLength(1)
  expect(await emitsCanary(result.client.outDir, 'data:image/png')).toBe(false)
})
// Without import protection, Start leaves the app's inline limit as it is.
test("vite build with import protection off: the app's inline-limit function is asked for the asset with Vite's arguments, once per build, and inlines it", async () => {
  const calls: Array<[string, string]> = []
  const result = await buildStart({
    bundler: 'vite',
    files: {
      'src/image.svg': `<svg xmlns="http://www.w3.org/2000/svg"></svg>`,
      'src/entry.ts': `import u from './image.svg'\nexport const m = u\n`,
      'src/router.ts': router,
    },
    entry: 'src/entry.ts',
    viteConfig: {
      build: {
        assetsInlineLimit: (file: string, content: Buffer) => {
          calls.push([path.basename(file), content.toString('utf8')])
          return true
        },
      },
    },
    start: { importProtection: { enabled: false } },
  })
  // (the client's and the SSR build's)
  const asked = ['image.svg', `<svg xmlns="http://www.w3.org/2000/svg"></svg>`]
  expect(calls).toEqual([asked, asked])
  const files = await readdir(result.client.outDir, { recursive: true })
  expect(files.filter((file) => file.endsWith('.svg'))).toEqual([])
})
test.fails(
  "rsbuild build: a stylesheet's url() of a denied file is mocked and reported",
  () => stylesheetUrl('rsbuild'),
)
