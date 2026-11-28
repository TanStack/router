/**
 * A client module with a server fn and a top-level call of a pre-bundled
 * dependency, requested in the first crawl of a fresh Vite dev server,
 * finishes transforming and runs `fn` as an RPC (SPEC J4.4).
 */
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { describe, expect, test } from 'vitest'
import { createAppDirectory } from '@tanstack/compiler-test-utils/app-directory'
import { setNodeEnv } from '@tanstack/compiler-test-utils/build-harness'
import { closeViteServer } from '@tanstack/compiler-test-utils/dev-server'
import { linkStartRuntime } from '../build-harness'
import { startPlugin, startPluginFiles } from '../dev-server'
import {
  runViteClient,
  startBrowserStartDevServer,
} from './importProtection/client-pages'

const head = `import { createServerFn } from '@tanstack/react-start'\n`

describe('Vite dev server', () => {
  /**
   * Creates a Vite dev server (empty dependency cache) on a temporary project
   * with Start's whole Vite plugin, Start's real runtime (`linkStartRuntime`),
   * `src/fn.ts` = `code`, requests the client
   * transform of `src/fn.ts`, and starts the server (`listen()`) once Vite
   * loads that module. The transform is then in flight when Vite's dependency
   * optimizer starts, so it is part of the optimizer's first crawl of static
   * imports (the optimizer's first run waits for it), whatever the timing. A
   * request made after the server started joins that crawl only when it
   * reaches Vite within 50 ms of the optimizer's start, which a loaded machine
   * can miss. Returns the code it served; fails when the transform has not
   * finished within 15 s.
   */
  async function transformClientModule(code: string) {
    // A temporary project whose dependencies resolve as from this directory
    const root = await createAppDirectory(__dirname, '.dev-transform-')
    let server: Awaited<ReturnType<typeof createServer>> | undefined
    const fnFile = path.join(root, 'src/fn.ts')
    let fnLoading!: () => void
    // Vite calls the load hooks of a module once it tracks its request
    const fnLoaded = new Promise<void>((resolve) => (fnLoading = resolve))
    let settled = false as boolean
    try {
      for (const [file, content] of Object.entries({
        ...startPluginFiles,
        'src/fn.ts': code,
      })) {
        await mkdir(path.dirname(path.join(root, file)), { recursive: true })
        await writeFile(path.join(root, file), content)
      }
      await linkStartRuntime(root)
      setNodeEnv('development')
      server = await createServer({
        root,
        configFile: false,
        logLevel: 'silent',
        cacheDir: path.join(root, '.vite'),
        appType: 'custom',
        // One address, as the harness's other servers: 127.0.0.1, because of
        // Node's address-family selection
        server: { host: '127.0.0.1', hmr: false, ws: false, watch: null },
        plugins: [
          {
            name: 'record-load',
            enforce: 'pre',
            load(id) {
              if (id === fnFile) {
                fnLoading()
              }
            },
          },
          startPlugin(root, {}),
        ],
      })
      // A server that is not listening yet has not started its dependency
      // optimizer (Vite starts it in `listen()`)
      const transformed =
        server.environments.client.transformRequest('/src/fn.ts')
      await Promise.race([fnLoaded, transformed.catch(() => {})])
      await server.listen()
      transformed.then(
        () => (settled = true),
        () => (settled = true),
      )
      await expect
        .poll(() => settled, {
          timeout: 15_000,
          message: 'the transform finished',
        })
        .toBe(true)
      return (await transformed)!.code
    } finally {
      // A hung server's optimizer waits for the hung transform: it writes
      // nothing more, and `close()` may wait for that transform
      await (!settled
        ? Promise.race([
            server?.close(),
            new Promise((resolve) => setTimeout(resolve, 3_000)),
          ])
        : server && closeViteServer(server))
      await rm(root, { recursive: true, force: true })
    }
  }

  /**
   * The client got `fn` as an RPC carrying its id, without the handler body
   * (`MARK_HANDLER`): the first request of a fresh dev server finishes
   * (`transformClientModule`) without the handler, and a real page of a dev
   * server of the same app runs `fn` as an RPC (its public `url`; the dev id
   * is implementation-specific, J4.4).
   */
  async function expectClientRpc(code: string) {
    expect(await transformClientModule(code)).not.toContain('MARK_HANDLER')
    const server = await startBrowserStartDevServer({
      // (the page's entry joins the optimizer's first crawl: its dependencies
      // are bundled before the page loads it, not found by the page's
      // request, which Vite answers with a reload once it bundled them again)
      config: { server: { warmup: { clientFiles: ['./src/fn.ts'] } } },
      files: { 'src/fn.ts': code },
    })
    const { result: rpc } = await runViteClient(
      server,
      '/src/fn.ts',
      `return { url: entry.fn.url }`,
    )
    expect(rpc).toEqual({ url: expect.any(String) })
  }

  // On main (before #8758), with an empty dependency cache, such a module
  // never finished transforming when its transform was part of Vite's first
  // crawl of static imports (requested before the server listens, or within
  // about 50 ms of the optimizer's start), and the page hung: the client
  // compiler loaded `zod` from inside the transform, and that load waited for
  // the optimizer, which waited for this transform.
  test.for([
    {
      name: 'a top-level member call',
      schema: `import { z } from 'zod'\nexport const schema = z.object({})`,
    },
    {
      name: 'a top-level call',
      schema: `import { object } from 'zod'\nexport const schema = object({})`,
    },
  ])(
    'transforms a client module with a server fn and $name of a pre-bundled dependency',
    async ({ schema }) => {
      await expectClientRpc(
        `${head}${schema}\nexport const fn = createServerFn().handler(() => 'MARK_HANDLER')`,
      )
    },
  )
})
