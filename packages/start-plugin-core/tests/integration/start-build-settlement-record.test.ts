/**
 * The Vite client-build record the server embeds: none once a build that empties the output directory starts
 * rendering, the written output at `writeBundle`. The in-memory build without watch:
 * `tests/start-manifest-plugin.test.ts`.
 */
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../build-start'
import {
  app,
  clientOnly,
  entry,
  expectRecovered,
  failedRebuild,
  scripts,
  start,
  watchedBuilds,
} from './start-build-settlement-app'
import type { Plugin } from 'vite'

describe('vite build --watch: the client-build record follows the output on disk', () => {
  test("Start's own generateBundle fails (a denied import): the document names no client file, then recovers", async () => {
    const { during, after, build } = await failedRebuild(
      {
        'src/secret.server.ts': `export const secret = 'MARK_SECRET'\n`,
        'src/client-only.ts': `import { secret } from './secret.server'
export const label = secret
`,
      },
      null,
      {
        start: { importProtection: { behavior: 'error' } },
        fix: { 'src/secret.server.ts': null },
      },
    )
    const { status, rendered, named } = during.served
    expect({ status, rendered, named }).toEqual({
      status: 200,
      rendered: true,
      named: {},
    })
    expectRecovered(after, build)
  })

  test("write: false in watch mode: another plugin's generateBundle fails, the document names the last client files, on disk", async () => {
    const { first, during, after, build } = await failedRebuild(
      { 'src/client-only.ts': clientOnly('MARK_EDIT') },
      'generateBundle',
      {
        viteConfig: { environments: { client: { build: { write: false } } } },
      },
    )
    const { status, rendered, named } = during.served
    expect({ status, rendered, named }).toEqual({
      status: 200,
      rendered: true,
      named: first.named,
    })
    expectRecovered(after, build)
  })

  test('watch.skipWrite: the client writes nothing, the document names no client file', async () => {
    const builds = watchedBuilds()
    let served!: Awaited<ReturnType<typeof builds.served>>
    const build = buildStart({
      bundler: 'vite',
      files: app,
      entry,
      start,
      viteConfig: {
        plugins: [builds.plugin],
        environments: {
          client: { build: { watch: { skipWrite: true } } },
        },
      },
      watchEdits: [
        {
          edits: { 'src/client-only.ts': clientOnly('MARK_EDIT') },
          when: async () => {
            served = await builds.served()
          },
        },
      ],
    })
    await expect(build).rejects.toThrow(
      'expected client and SSR outputs, got ssr',
    )
    const { status, rendered, named } = served
    expect({ status, rendered, named }).toEqual({
      status: 200,
      rendered: true,
      named: {},
    })
    expect(builds.state.clientRenders).toBeGreaterThan(0)
    expect(builds.state.clientWrites).toBe(0)
  })
})

describe('vite build: the client-build record is of the written bundle', () => {
  test('a stylesheet renamed by a later plugin: the document links the renamed file, on disk', async () => {
    const builds = watchedBuilds()
    const rename: Plugin = {
      name: 'test:rename-css',
      enforce: 'post',
      applyToEnvironment: (environment) => environment.name === 'client',
      generateBundle: {
        order: 'post',
        handler(_options, bundle) {
          for (const output of Object.values(bundle)) {
            const css =
              output.type === 'chunk' && output.viteMetadata?.importedCss
            if (!css) {
              continue
            }
            for (const old of [...css]) {
              const fileName = old.replace(/[^/]+$/, (name) => `final-${name}`)
              const asset = bundle[old]
              if (asset?.type === 'asset' && !bundle[fileName]) {
                this.emitFile({
                  type: 'asset',
                  fileName,
                  source: asset.source,
                })
                delete bundle[old]
              }
              css.delete(old)
              css.add(fileName)
            }
          }
        },
      },
    }
    await buildStart({
      bundler: 'vite',
      files: {
        ...app,
        'src/app.css': `.probe { color: red; }\n`,
        'src/client-entry.ts': `import './app.css'
${app['src/client-entry.ts']}`,
      },
      entry,
      start,
      viteConfig: { plugins: [builds.plugin, rename] },
    })
    const served = await builds.served()
    const css = Object.keys(served.named).filter((file) =>
      file.endsWith('.css'),
    )
    expect(css.length).toBeGreaterThan(0)
    expect(
      css.every((file) => file.split('/').pop()!.startsWith('final-')),
    ).toBe(true)
    expect(css.filter((file) => served.named[file] === null)).toEqual([])
    expect(scripts(served).missing).toEqual([])
  })

  test.for(['client', 'ssr'])(
    'cssCodeSplit: false on %s only: the document links the route’s styles, on disk',
    async (environment) => {
      const builds = watchedBuilds()
      await buildStart({
        bundler: 'vite',
        files: {
          ...app,
          'src/index.css': `.probe { color: red; }\n`,
          'src/routes/index.tsx': `import '../index.css'
${app['src/routes/index.tsx']}`,
        },
        entry,
        start,
        viteConfig: {
          plugins: [builds.plugin],
          environments: { [environment]: { build: { cssCodeSplit: false } } },
        },
      })
      const served = await builds.served()
      const css = Object.entries(served.named).filter(([file]) =>
        file.endsWith('.css'),
      )
      expect(css.length).toBeGreaterThan(0)
      expect(css.every(([, code]) => code?.includes('.probe'))).toBe(true)
    },
  )

  test('a client with two entries: the build fails and writes no JavaScript', async () => {
    let clientDir = ''
    const outDir: Plugin = {
      name: 'test:client-out-dir',
      applyToEnvironment: (environment) => environment.name === 'client',
      buildStart() {
        clientDir = path.resolve(
          this.environment.config.root,
          this.environment.config.build.outDir,
        )
      },
    }
    const failed = await buildStart({
      bundler: 'vite',
      files: {
        ...app,
        'src/second.ts': `import { createServerFn } from '@tanstack/react-start'
export const second = createServerFn().handler(async () => 'MARK_SECOND')
console.log(second)
`,
      },
      entry,
      start,
      viteConfig: {
        plugins: [outDir],
        environments: {
          client: {
            build: {
              rolldownOptions: {
                input: {
                  index: 'src/client-entry.ts',
                  second: 'src/second.ts',
                },
              },
            },
          },
        },
      },
    }).then(
      () => null,
      (error: unknown) => error,
    )
    expect(String(failed)).toContain('multiple entries detected')
    const js = existsSync(clientDir)
      ? readdirSync(clientDir, { recursive: true }).filter((file) =>
          String(file).endsWith('.js'),
        )
      : []
    expect(js).toEqual([])
  })
})
