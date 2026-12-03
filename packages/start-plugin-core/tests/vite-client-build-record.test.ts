/**
 * When the Vite host sets its client-build record: none when a build that empties its output directory starts
 * rendering, the written output at `writeBundle`, an unwritten build's at `generateBundle`, never a dev server's; the
 * RSC provider list likewise. Watch rows: `tests/integration/start-build-settlement-record.test.ts`.
 */
import path from 'node:path'
import { normalizePath } from 'vite'
import { describe, expect, test, vi } from 'vitest'
import { START_ENVIRONMENT_NAMES } from '../src/constants'
import { startManifestPlugin } from '../src/vite/start-manifest-plugin/plugin'
import { providerListPlugin } from '../src/vite/server-fn-plugins'
import { resolvedVirtualId } from '../src/vite/createVirtualModule'
import type {
  ClientBuilds,
  ClientOutput,
  Session,
  ViteCompilerState,
} from '../src/vite/compiler-state'

vi.mock('@tanstack/start-server-core/virtual-modules', () => ({
  VIRTUAL_MODULES: {
    startManifest: 'tanstack-start-manifest:v',
    serverFnResolver: '#tanstack-start-server-fn-resolver',
  },
}))

// A resolved Vite root: absolute and normalized on every system (`/app` is not absolute on Windows).
const root = normalizePath(path.resolve('/app'))

const bundle = {
  'entry.js': {
    type: 'chunk',
    fileName: 'entry.js',
    code: 'export {}',
    isEntry: true,
    imports: [],
    dynamicImports: [],
    moduleIds: [],
    viteMetadata: { importedCss: new Set<string>() },
  },
}

describe('the Vite client-build record', () => {
  test.for([
    {
      name: 'an in-memory build: the output at generateBundle, nothing withdrawn',
      mode: 'build',
      write: false,
      watch: null,
      writes: false,
      calls: ['output'],
    },
    {
      name: 'an output directory outside the root is not emptied: nothing withdrawn',
      mode: 'build',
      write: true,
      outDir: '../dist',
      watch: null,
      writes: true,
      calls: ['output'],
    },
    {
      name: 'an output directory named `..client` is inside the root: Vite empties it, the record is withdrawn',
      mode: 'build',
      write: true,
      outDir: '..client',
      watch: null,
      writes: true,
      calls: ['none', 'output'],
    },
    {
      name: 'the root as output directory is not emptied: nothing withdrawn',
      mode: 'build',
      write: true,
      outDir: '.',
      watch: null,
      writes: true,
      calls: ['output'],
    },
    {
      name: 'an output dir outside the root is not emptied: nothing withdrawn',
      mode: 'build',
      write: true,
      output: { dir: '../outside' },
      watch: null,
      writes: true,
      calls: ['output'],
    },
    {
      name: 'watch.skipWrite with build.write: false leaves the directory unchanged: the output at generateBundle',
      mode: 'build',
      write: false,
      watch: { skipWrite: true },
      writes: false,
      calls: ['output'],
    },
    {
      name: "a dev server's bundled client: no record",
      mode: 'dev',
      write: true,
      watch: null,
      writes: true,
      calls: [],
    },
  ])('$name', (row) => {
    const { mode, write, watch, writes, calls: expected } = row
    const calls: Array<string> = []
    const clientBuilds = {
      setClientBuild: (_environment: unknown, output: ClientOutput | null) => {
        calls.push(output ? 'output' : 'none')
      },
      embedClientBuild: () => Promise.resolve(null),
    } as unknown as ClientBuilds
    const plugin = (
      startManifestPlugin({
        getConfig: () =>
          ({
            startConfig: {
              server: { build: { inlineCss: { enabled: false } } },
            },
          }) as any,
        clientBuilds,
      }) as Array<any>
    ).find((item) => item.name === 'tanstack-start:start-manifest-client-build')
    const ctx = {
      environment: {
        name: START_ENVIRONMENT_NAMES.client,
        mode,
        config: {
          root,
          build: {
            write,
            watch,
            outDir: 'outDir' in row ? row.outDir : 'dist',
            emptyOutDir: 'emptyOutDir' in row ? row.emptyOutDir : null,
            rolldownOptions: {
              output: 'output' in row ? row.output : undefined,
            },
          },
        },
      },
      meta: { watchMode: watch !== null },
    }
    plugin.renderStart.handler.call(ctx)
    plugin.generateBundle.handler.call(ctx, {}, bundle, writes)
    if (writes) {
      plugin.writeBundle.handler.call(ctx, {}, bundle)
    }
    expect(calls).toEqual(expected)
  })
})

describe("a separate provider's list (RSC)", () => {
  function listOf() {
    const session = { providerListed: null } as unknown as Session
    const state = {
      ssrIsProvider: false,
      opts: { providerEnvName: 'rsc' },
      sessionOf: () => session,
    } as unknown as ViteCompilerState
    const plugin = providerListPlugin(state) as any
    const resolver = resolvedVirtualId('#tanstack-start-server-fn-resolver')
    let meta: Record<string, unknown> | null = null
    const ctx = (watch: boolean, write: boolean) => ({
      environment: {
        name: 'rsc',
        mode: 'build',
        config: {
          root,
          build: { write, watch: watch ? {} : null, outDir: 'dist' },
        },
      },
      meta: { watchMode: watch },
      getModuleInfo: (id: string) =>
        id === resolver && meta ? { meta } : null,
    })
    return {
      plugin,
      ctx,
      listed: () => session.providerListed && [...session.providerListed],
      load: (ids: Array<string> | null) => {
        meta = ids && { 'tanstack-start:provider-list': ids }
      },
    }
  }

  // `write: false` in watch mode writes: its list is the provider's
  test('write: false in watch mode: the written build commits its list', () => {
    const { plugin, ctx, listed, load } = listOf()
    const c = ctx(true, false)
    plugin.renderStart.handler.call(c)
    load(['a', 'b'])
    plugin.generateBundle.handler.call(c)
    plugin.writeBundle.handler.call(c)
    expect(listed()).toEqual(['a', 'b'])
  })

  // the next written build bundles no resolver module: its list is none, not the failed build's
  test("a written build without the resolver module lists none, not a failed build's ids", () => {
    const { plugin, ctx, listed, load } = listOf()
    const c = ctx(true, true)
    plugin.renderStart.handler.call(c)
    load(['stale'])
    // fails in its output phase: no writeBundle
    plugin.renderStart.handler.call(c)
    load(null)
    plugin.writeBundle.handler.call(c)
    expect(listed()).toEqual(null)
  })
})
