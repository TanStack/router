/**
 * The server fn a server built after a client build answers: a fixed custom id
 * whose definition moves in a watch rebuild (known bug), and a server built
 * after a failed client rebuild.
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { buildStart } from '../build-start'
import {
  app,
  callGreet,
  entry,
  fns,
  start,
  unresolvedImport,
} from './start-build-settlement-app'

describe('vite build --watch: a fixed custom server fn id whose provider moves', () => {
  const moved = {
    'src/moved.ts': fns('MARK_MOVED'),
    'src/client-entry.ts': `export { getRouter } from './router'
export { label } from './client-only'
export { greet } from './moved'
`,
  }
  test('a build of the app after the move answers the id with the moved function', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: { ...app, ...moved },
      entry,
      start,
    })
    const { result } = await build.ssr.run(callGreet)
    expect(result).toBe('MARK_MOVED')
  })

  // Known bug: the allocator never releases `greet_fixed` in a watch build.
  test.fails(
    'the call of the id answers the function at its new place',
    async () => {
      const build = await buildStart({
        bundler: 'vite',
        files: app,
        entry,
        start,
        watchEdits: [{ edits: moved, rebuilds: ['ssr'] }],
      })
      const { result } = await build.ssr.run(callGreet)
      expect(result).toBe('MARK_MOVED')
    },
  )
})

describe('hand-ordered builds: a client rebuild fails before the server builds', () => {
  test('the server answers the call of the last written client build', async () => {
    const build = await buildStart({
      bundler: 'vite',
      files: app,
      entry,
      start,
      viteConfig: { environments: { client: { build: { watch: {} } } } },
      viteBuild: async (builder) => {
        const watcher = (await builder.build(
          builder.environments.client!,
        )) as unknown as {
          on: (event: 'event', listener: (e: { code: string }) => void) => void
          close: () => Promise<void>
        }
        const next = (code: string) =>
          new Promise<void>((resolve, reject) => {
            const timer = setTimeout(
              () => reject(new Error(`test: no ${code} of the client`)),
              20_000,
            )
            watcher.on('event', (e) => {
              if (e.code === code) {
                clearTimeout(timer)
                resolve()
              }
            })
          })
        try {
          await next('BUNDLE_END')
          const failed = next('ERROR')
          for (const [file, text] of Object.entries(unresolvedImport)) {
            await writeFile(path.join(builder.config.root, file), text)
          }
          await failed
        } finally {
          await watcher.close()
        }
        await builder.build(builder.environments.ssr!)
      },
    })
    const { result } = await build.ssr.run(callGreet)
    expect(result).toBe('MARK_GREET')
  })
})
