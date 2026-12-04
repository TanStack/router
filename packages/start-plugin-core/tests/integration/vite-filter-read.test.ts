/**
 * Assumption test: Start's Vite plugins set their transform filters from the
 * resolved config (`configResolved`), after the plugin objects exist; Vite's
 * dev server and Rolldown's build read a hook's `filter` after that.
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../build-start'
import { startDevServer } from '../dev-server'
import type { Plugin } from 'vite'

/** A plugin whose transform filter matches no id until the config resolves. */
function lateFilter(): Plugin {
  const include = [/^\0no-module$/]
  return {
    name: 'test:late-filter',
    configResolved() {
      include.splice(0, Infinity, /\/src\/entry\.ts$/)
    },
    transform: {
      filter: { id: { include } },
      handler: (code) => code.replace('MARK_BEFORE', 'MARK_AFTER'),
    },
  }
}

const entry = `export const mark = () => 'MARK_BEFORE'\n`

describe('Vite reads a transform filter set at configResolved', () => {
  test('in a build', async () => {
    const { client } = await buildStart({
      bundler: 'vite',
      files: { 'src/entry.ts': entry },
      entry: 'src/entry.ts',
      viteConfig: { plugins: [lateFilter()] },
    })
    expect((await client.run('return entry.mark()')).result).toBe('MARK_AFTER')
  })

  test('on a dev server', async () => {
    const server = await startDevServer({
      files: { 'src/entry.ts': entry },
      plugins: [lateFilter()],
    })
    const module = await server.import('/src/entry.ts')
    expect(module.mark()).toBe('MARK_AFTER')
  })
})
