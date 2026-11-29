/**
 * A client module with a server fn and a top-level call of a pre-bundled
 * dependency, requested in the first crawl of a fresh Vite dev server, finishes
 * transforming and runs `fn` as an RPC (SPEC J4.4).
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
   * Requests the client transform before `listen()`, so it is part of the
   * optimizer's first crawl whatever the timing; fails when it has not finished
   * within 15 s.
   */
  async function transformClientModule(code: string) {
    const root = await createAppDirectory(__dirname, '.dev-transform-')
    let server: Awaited<ReturnType<typeof createServer>> | undefined
    const fnFile = path.join(root, 'src/fn.ts')
    let fnLoading!: () => void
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
        // 127.0.0.1 because of Node's address-family selection.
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
      // A hung server's `close()` may wait for the hung transform.
      await (!settled
        ? Promise.race([
            server?.close(),
            new Promise((resolve) => setTimeout(resolve, 3_000)),
          ])
        : server && closeViteServer(server))
      await rm(root, { recursive: true, force: true })
    }
  }

  async function expectClientRpc(code: string) {
    expect(await transformClientModule(code)).not.toContain('MARK_HANDLER')
    const server = await startBrowserStartDevServer({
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

  // On main (before #8758) the transform waited for the optimizer, which waited
  // for it: the page hung.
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
