// Main bug: these forms emit a denied file's text in a mock-mode client build, unreported (KNOWN-BUGS.md); the rows of
// the last table are fixed (KNOWN-BUGS J6).
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rejection } from '../../importProtection/start-apps'
import { importersIn } from './hosts'

const CANARY = 'CANARY_DENIED_TEXT'

const secrets = `export const s = '${CANARY}'\n`

/** Whether an output file holds the canary, as text or inside a `data:` URL (base64 or URI-encoded). */
async function emitsCanary(dir: string): Promise<boolean> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue
    }
    const text = await readFile(
      path.join(entry.parentPath, entry.name),
      'latin1',
    )
    const inlined = [...text.matchAll(/data:[^,"'`\s]*,[^"'`\s)]*/g)].map(
      ([url]) => {
        const [head, body] = [
          url.slice(0, url.indexOf(',')),
          url.slice(url.indexOf(',') + 1),
        ]
        return head.endsWith(';base64')
          ? Buffer.from(body, 'base64').toString('latin1')
          : decodeURIComponent(body)
      },
    )
    if ([text, ...inlined].some((t) => t.includes(CANARY))) {
      return true
    }
  }
  return false
}

const router = `import './entry'
export const getRouter = () => undefined
`

async function mockedAndReported(
  bundler: 'vite' | 'rsbuild',
  _name: string,
  entry: string,
  files: Record<string, string>,
) {
  const result = await buildStart({
    bundler,
    files: { ...files, 'src/entry.ts': entry, 'src/router.ts': router },
    entry: 'src/entry.ts',
    start: { importProtection: { behavior: 'mock', mockAccess: 'off' } },
  })
  expect(await emitsCanary(result.client.outDir)).toBe(false)
  expect(importersIn(result, 'client')).toEqual(['src/entry.ts'])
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
  [
    'vite',
    'a marked file of no language, ?raw',
    `import t from './S.mdx?raw'\nexport const m = t\n`,
    {
      'src/S.mdx': `import '@tanstack/react-start/server-only'\n\n${CANARY}\n`,
    },
  ],
  [
    'vite',
    'a marked file that does not parse, ?raw',
    `import t from './bad.ts?raw'\nexport const m = t\n`,
    {
      'src/bad.ts': `import '@tanstack/react-start/server-only'\nconst = {{ ${CANARY}\n`,
    },
  ],
])('%s build: %s is mocked and reported', mockedAndReported)

test.each<['vite' | 'rsbuild', string, string, Record<string, string>]>([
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
