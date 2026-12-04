import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer, normalizePath } from 'vite'
import { expect, test } from 'vitest'
import { optimizerQuietResolve } from '../../src/vite/compiler-state'
import type { Plugin } from 'vite'

/** A Vite dev server over an app with one installed package, `dep`. */
async function devServer(plugins: Array<Plugin>) {
  const root = await realpath(
    await mkdtemp(path.join(tmpdir(), 'start-quiet-resolve-')),
  )
  await mkdir(path.join(root, 'node_modules/dep'), { recursive: true })
  await mkdir(path.join(root, 'src'))
  await Promise.all(
    Object.entries({
      'node_modules/dep/package.json': JSON.stringify({
        name: 'dep',
        type: 'module',
        main: './index.js',
      }),
      'node_modules/dep/index.js': 'export const dep = 1\n',
      'src/a.js': "import { dep } from 'dep'\nexport { dep }\n",
    }).map(([file, code]) => writeFile(path.join(root, file), code)),
  )
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    server: { port: 0, ws: false },
    plugins,
  })
  return {
    root,
    server,
    async [Symbol.asyncDispose]() {
      await server.close()
      await rm(root, { recursive: true, force: true })
    },
  }
}

test('an analysis resolve in client dev skips the asking plugin and registers no optimizer dependency', async () => {
  // (both before Vite's resolver; the optimizer's own scan of `index.html`
  // asks too: only `dep` counts)
  let selfAsked = 0
  const scans: Array<boolean> = []
  const self: Plugin = {
    name: 'self',
    enforce: 'pre',
    resolveId(source) {
      if (source === 'dep') {
        selfAsked++
      }
      return null
    },
  }
  const other: Plugin = {
    name: 'other',
    enforce: 'pre',
    resolveId(source, _importer, options) {
      if (source === 'dep') {
        scans.push((options as { scan?: boolean }).scan === true)
      }
      return null
    },
  }
  await using app = await devServer([self, other])
  const client = app.server.environments.client
  const resolve = optimizerQuietResolve(client, self)!

  const resolved = await resolve('dep', path.join(app.root, 'src/a.js'))

  expect(resolved?.id).toBe(
    normalizePath(path.join(app.root, 'node_modules/dep/index.js')),
  )
  expect(selfAsked).toBe(0)
  expect(scans).toEqual([true])
  expect(Object.keys(client.depsOptimizer!.metadata.discovered)).not.toContain(
    'dep',
  )
  // the server's environment keeps the caller's resolve
  expect(optimizerQuietResolve(app.server.environments.ssr, self)).toBeNull()
})
