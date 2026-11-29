// Rsbuild dev: after edits, and after a restart on the persistent cache, the
// pages link what a dev server started on the edited app links (Start manifest).
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import { reactApp } from '../hydrate-dev-edits'
import { pageApp } from '../importProtection/hosts'
import { rsbuildEntries } from '../route-css-cases'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

const route = (path: string, body: string, imports = '') =>
  `import { createFileRoute } from '@tanstack/react-router'
${imports}export const Route = createFileRoute('${path}')({
  component: () => <p>${body}</p>,
})
`

const files = {
  ...rsbuildEntries,
  'src/router.ts': reactApp['src/router.ts'],
  'src/routes/__root.tsx': pageApp['src/routes/__root.tsx'],
  'src/routes/index.tsx': route('/', 'home'),
  'src/routes/a.tsx': route('/a', 'MARK_A_V1'),
  'src/lib/format.ts': `export const format = (value: string) => '[' + value + ']'\n`,
  'src/routes/a.css': `.a { color: rgb(1, 2, 3); }\n`,
  'src/routes/b.css': `.b { color: rgb(4, 5, 6); }\n`,
}

/** `src/lib/` modules go to a chunk of their own. */
const config = {
  tools: { htmlPlugin: false },
  splitChunks: {
    cacheGroups: {
      lib: {
        name: 'lib',
        test: /[\\/]src[\\/]lib[\\/]/,
        chunks: 'async',
        enforce: true,
      },
    },
  },
} as const

/** The `<link>` tags of the page the server renders at `path`, in order. */
async function linksAt(server: RsbuildDevServer, path: string) {
  const response = await fetch(new URL(path, server.url).href)
  const html = await response.text()
  return {
    status: response.status,
    links: [...html.matchAll(/<link\b[^>]*>/g)].map(([tag]) => tag),
  }
}

async function linksOf(server: RsbuildDevServer) {
  const links: Record<string, Awaited<ReturnType<typeof linksAt>>> = {}
  for (const path of ['/', '/a', '/b']) {
    links[path] = await linksAt(server, path)
  }
  return links
}

const start = (app: Record<string, string>, extraConfig = {}) =>
  startRsbuildStartDevServer({
    browser: true,
    hmr: true,
    config: { ...config, ...extraConfig },
    files: app,
  })

const aWithImports = route(
  '/a',
  '{format("MARK_A_V2")}',
  `import { format } from '../lib/format'\nimport './a.css'\n`,
)

describe('Rsbuild dev: the Start manifest after edits', () => {
  test('pages link what a dev server started on the edited app links', async () => {
    const server = await start(files)
    const app: Record<string, string> = { ...files }
    const edit = async (changes: Record<string, string>) => {
      Object.assign(app, changes)
      await server.edit(changes)
    }
    const before = await linksAt(server, '/a')
    expect(before.status).toBe(200)

    // Nothing structural, an import of the lib chunk, a CSS import, a route
    await edit({ 'src/routes/a.tsx': route('/a', 'MARK_A_V2') })
    expect(await linksAt(server, '/a')).toEqual(before)

    await edit({
      'src/routes/a.tsx': route(
        '/a',
        '{format("MARK_A_V3")}',
        `import { format } from '../lib/format'\n`,
      ),
    })
    expect((await linksAt(server, '/a')).links).toContainEqual(
      expect.stringContaining('/lib.js'),
    )

    await edit({
      'src/routes/a.tsx': route(
        '/a',
        '{format("MARK_A_V4")}',
        `import { format } from '../lib/format'\nimport './a.css'\n`,
      ),
    })
    expect((await linksAt(server, '/a')).links).toContainEqual(
      expect.stringMatching(/rel="stylesheet"/),
    )

    await edit({
      'src/routes/b.tsx': route('/b', 'MARK_B', `import './b.css'\n`),
    })
    await server.settle()
    const edited = await linksOf(server)
    expect(edited['/b']!.status).toBe(200)

    await server.close()
    const fresh = await start(app)
    expect(edited).toEqual(await linksOf(fresh))
  })

  test('pages of a server restarted from the persistent cache link the edit made while it was down', async () => {
    const buildCache = { performance: { buildCache: true } }
    const first = await start(files, buildCache)
    expect((await linksAt(first, '/a')).links).not.toContainEqual(
      expect.stringContaining('/lib.js'),
    )
    await first.stop()
    await writeFile(path.join(first.root, 'src/routes/a.tsx'), aWithImports)
    const server = await first.restart()
    const links = await linksOf(server)
    expect(links['/a']!.links).toContainEqual(
      expect.stringContaining('/lib.js'),
    )
    expect(links['/a']!.links).toContainEqual(
      expect.stringMatching(/rel="stylesheet"/),
    )

    const fresh = await start({ ...files, 'src/routes/a.tsx': aWithImports })
    expect(links).toEqual(await linksOf(fresh))
  })
})
