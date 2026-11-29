// Rsbuild dev: a file removed and back with the same text while the SSR
// compilation of the removal is held; Rspack resolves the importer's import
// again without building it, so only the compiler's invalidation can.
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
import type { RsbuildPlugin, Rspack } from '@rsbuild/core'

const compileTimeout = 30_000

const builder = `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()
`

type Held = typeof globalThis & { __tsrTestHold?: Promise<void> }

/** A loader that holds the modules it runs on while `__tsrTestHold` is set. */
const holdingLoader = `module.exports = function (source) {
  const callback = this.async()
  const hold = globalThis.__tsrTestHold
  if (hold) {
    hold.then(() => callback(null, source))
  } else {
    callback(null, source)
  }
}
`

/** Holds `src/page.ts` in SSR; `clientDone()` resolves at the client's next compilation end. */
function holdSsr(): RsbuildPlugin & { clientDone: () => Promise<void> } {
  let waiters: Array<() => void> = []
  return {
    name: 'test:hold-ssr',
    clientDone: () => new Promise<void>((resolve) => waiters.push(resolve)),
    setup(api) {
      api.modifyRspackConfig((config, { environment }) => {
        if (environment.name === 'ssr') {
          config.module.rules ??= []
          config.module.rules.push({
            test: /[\\/]src[\\/]page\.ts$/,
            enforce: 'post',
            use: [
              {
                loader: path.join(
                  api.context.rootPath,
                  'harness/holding-loader.cjs',
                ),
              },
            ],
          })
          return
        }
        config.plugins.push({
          apply(compiler: Rspack.Compiler) {
            compiler.hooks.done.tap('test:hold-ssr', () => {
              const done = waiters
              waiters = []
              for (const resolve of done) {
                resolve()
              }
            })
          },
        })
      })
    },
  }
}

describe('Rsbuild dev: a file removed and back while another environment compiles', () => {
  test("the importer's client output is compiled against the file", async () => {
    const plugin = holdSsr()
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      config: { plugins: [plugin] },
      files: {
        'harness/holding-loader.cjs': holdingLoader,
        'src/lib/a.ts': builder,
        'src/page.ts': `import { base } from './lib/a'
export const page = base.handler(async () => 'MARK_PAGE')
`,
        'src/entry.ts': `import { page } from './page'
console.log(page)
`,
      },
    })
    const client = async () =>
      Object.values(await server.outputs('client')).join('\n')
    expect(server.errors).toEqual([])
    expect(await client()).not.toContain('MARK_PAGE')
    let release!: () => void
    ;(globalThis as Held).__tsrTestHold = new Promise<void>((resolve) => {
      release = resolve
    })
    try {
      const removed = plugin.clientDone()
      await rm(path.join(server.root, 'src/lib/a.ts'))
      await removed
      const back = plugin.clientDone()
      await writeFile(path.join(server.root, 'src/lib/a.ts'), builder)
      await back
    } finally {
      delete (globalThis as Held).__tsrTestHold
      release()
    }
    await server.settle()
    await expect
      .poll(client, { timeout: compileTimeout })
      .not.toContain('MARK_PAGE')
  })
})
