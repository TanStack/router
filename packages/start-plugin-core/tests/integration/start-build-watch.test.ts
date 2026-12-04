/**
 * `vite build --watch` of a Start app: a virtual module, a module another
 * plugin compiles, and what Start relies on of Rolldown's watch mode. The
 * client build the server embeds: `start-build-watch-manifest.test.ts`.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import mdx from '@mdx-js/rollup'
import { describe, expect, test } from 'vitest'

import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { callByIdExports } from '../build-harness'
import { buildStart } from '../build-start'

import { buildWatchSuite, files } from './start-build-watch-cases'
import type { Plugin } from 'vite'

buildWatchSuite('vite')

describe('vite build --watch: a virtual module', () => {
  test('an importer of a factory the virtual module stops exporting keeps its handler', async () => {
    const resolvedId = '\0virtual:kit'
    const kit: Plugin = {
      name: 'test:kit',
      resolveId: (source) =>
        source === 'virtual:kit' ? resolvedId : undefined,
      load(id) {
        if (id !== resolvedId) {
          return undefined
        }
        const file = path.join(this.environment.config.root, 'kit.txt')
        this.addWatchFile(file)
        return readFileSync(file, 'utf8') === 'factory'
          ? `import { createServerFn } from '@tanstack/react-start'
export const authed = createServerFn()
export const version = 1
`
          : `export const authed = { handler: (fn) => fn }
export const version = 2
`
      },
    }
    const { client } = await buildStart({
      bundler: 'vite',
      files: {
        'kit.txt': 'factory',
        'src/fns.ts': `import { authed } from 'virtual:kit'
export const getSecret = authed.handler(() => 'MARK_KIT')
`,
        'src/entry.ts': `export { getSecret } from './fns'
export { version } from 'virtual:kit'
`,
      },
      entry: 'src/entry.ts',
      viteConfig: { plugins: [kit] },
      watchEdits: { 'kit.txt': 'plain' },
    })
    expect(
      (await client.run(`return [entry.version, entry.getSecret()]`)).result,
    ).toEqual([2, 'MARK_KIT'])
  })
})

describe('vite build --watch: a module another plugin compiles', () => {
  test('an MDX module gets the file an edit stops marking server-only', async () => {
    const { client } = await buildStart({
      bundler: 'vite',
      files: {
        'src/lib.ts': `import '@tanstack/react-start/server-only'
export const secret = () => 'MARK_LIB'
`,
        'src/page.mdx': `import { secret } from './lib'

export const read = () => secret()

# Page
`,
        'src/entry.ts': `export { read } from './page.mdx'
`,
      },
      entry: 'src/entry.ts',
      start: { importProtection: { behavior: 'mock' } },
      viteConfig: { plugins: [{ enforce: 'pre', ...mdx() }] },
      watchEdits: {
        'src/lib.ts': `export const secret = () => 'MARK_LIB'
`,
      },
    })
    expect((await client.run(`return entry.read()`)).result).toBe('MARK_LIB')
  })
})

describe('vite build --watch: a module of a custom type', () => {
  test('a server function its edit removes leaves the server build', async () => {
    // (Start compiles a `.custom` module in its late pass only: its id is no script's)
    const custom: Plugin = {
      name: 'test:custom-type',
      enforce: 'pre',
      load(id) {
        return id.endsWith('.custom')
          ? { code: readFileSync(id, 'utf8'), moduleType: 'js' }
          : null
      },
    }
    const { ssr } = await buildStart({
      bundler: 'vite',
      files: {
        'src/module.custom': `import { createServerFn } from '@tanstack/react-start'
export const one = createServerFn().handler(async () => 'MARK_ONE')
;globalThis.one = one
`,
        'src/client-entry.ts': `import './module.custom'\nexport const c = 1\n`,
        'src/ssr-entry.ts': callByIdExports,
      },
      entry: { client: 'src/client-entry.ts', ssr: 'src/ssr-entry.ts' },
      start: { serverFns: { generateFunctionId: () => 'MARK_FN_ID' } },
      viteConfig: { plugins: [custom] },
      watchEdits: { 'src/module.custom': `;globalThis.current = 2\n` },
    })
    expect(ssr.where('MARK_FN_ID')).toBe('nowhere')
  })
})

describe('vite build --watch: warnings', () => {
  test("a rebuild prints no warning of a file the session's first build printed", async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: {
        'src/shared.ts': `export const shared = { staleTime: 1 }\n`,
        'src/other.ts': `export const other = 1\n`,
        'src/routes/x.tsx': `import { createFileRoute } from '@tanstack/react-router'
import { shared } from '../shared'
export const Route = createFileRoute('/x')({ ...shared, component: () => <p>MARK_PAGE</p> })
`,
        'src/entry.ts': `export { Route } from './routes/x'\nexport { other } from './other'\n`,
      },
      entry: 'src/entry.ts',
      watchEdits: [
        { edits: { 'src/other.ts': `export const other = 2\n` } },
        { edits: { 'src/other.ts': `export const other = 3\n` } },
      ],
    })
    const warned = (diagnostics: typeof build.diagnostics) =>
      findDiagnostics(diagnostics, {
        severity: 'warning',
        file: 'src/routes/x.tsx',
        root: build.root,
      }).length
    expect({
      first: warned(build.firstBuild),
      rebuilds: [...build.steps, build.diagnostics].map(warned),
    }).toEqual({ first: 1, rebuilds: [0, 0] })
  })
})

// Assumption tests: what Start's watch builds rely on of Rolldown's watch mode,
// which its documentation does not promise.
describe('vite build --watch: assumption tests', () => {
  // With incremental rebuilds, a module stale only through a dependency would
  // keep its old output.
  test('a rebuild transforms every module of the first build again', async () => {
    const builds: Record<string, Array<Set<string>>> = { client: [], ssr: [] }
    const record: Plugin = {
      name: 'test:transforms',
      buildStart() {
        builds[this.environment.name]?.push(new Set())
      },
      transform(_code, id) {
        if (!id.includes('/node_modules/')) {
          builds[this.environment.name]?.at(-1)?.add(id)
        }
        return null
      },
    }
    await buildStart({
      bundler: 'vite',
      files,
      entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
      viteConfig: { plugins: [record] },
      watchEdits: { 'greeting.ts': `export const greeting = 'MARK_AFTER'\n` },
    })
    for (const env of ['client', 'ssr']) {
      const [first, ...rebuilds] = builds[env]!
      expect(first!.size).toBeGreaterThan(0)
      expect(rebuilds.length).toBeGreaterThan(0)
      for (const rebuild of rebuilds) {
        expect([...first!].filter((id) => !rebuild.has(id))).toEqual([])
      }
    }
  })

  test("a plugin context's resolve still answers after its build ended", async () => {
    let resolve:
      | ((source: string, importer: string) => Promise<{ id: string } | null>)
      | undefined
    let answer: string | null | undefined
    const keep: Plugin = {
      name: 'test:kept-resolver',
      buildStart() {
        if (this.environment.name === 'ssr' && !resolve) {
          resolve = (source, importer) => this.resolve(source, importer)
        }
      },
      async watchChange(id) {
        if (this.environment.name === 'ssr' && id.endsWith('greeting.ts')) {
          const importer = id.replace(/greeting\.ts$/, 'fns.ts')
          answer = (await resolve!('./greeting', importer))?.id ?? null
        }
      },
    }
    const build = await buildStart({
      bundler: 'vite',
      files,
      entry: { client: 'client-entry.ts', ssr: 'ssr-entry.ts' },
      viteConfig: { plugins: [keep] },
      watchEdits: { 'greeting.ts': `export const greeting = 'MARK_AFTER'\n` },
    })
    expect(answer).toBe(path.join(build.root, 'greeting.ts'))
  })
})
