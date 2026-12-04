/**
 * An Rsbuild portable persistent cache read from another path after the app
 * moved (SPEC G4): the allowed import stays real, the denied one is mocked and
 * reported.
 */
import { mkdtempSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import path from 'node:path'
import { runDirectory } from '@tanstack/compiler-test-utils/run-directory'
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { importersIn } from './hosts'
import type { StartBuild } from '../../build-harness'

const files = {
  'src/lib/allowed.server.ts': `export const allowed = () => 'MARK_ALLOWED'\n`,
  'src/lib/denied.server.ts': `export const denied = () => 'MARK_DENIED'\n`,
  'src/entry.ts': `import { allowed } from './lib/allowed.server'
import { denied } from './lib/denied.server'
const text = (value: unknown) =>
  typeof value === 'string' && value.startsWith('MARK_') ? value : 'mock'
export const read = () => [text(allowed()), text(denied())]
`,
}

test('rsbuild: a persistent cache moved to another path builds the app correctly', async () => {
  const cacheDirectory = mkdtempSync(path.join(runDirectory(), 'cache-'))
  const build = () =>
    buildStart({
      bundler: 'rsbuild',
      files,
      entry: 'src/entry.ts',
      rsbuildConfig: {
        performance: { buildCache: { cacheDirectory } },
        tools: {
          rspack: (config) => {
            if (
              typeof config.cache === 'object' &&
              config.cache.type === 'persistent'
            ) {
              config.cache.portable = true
            }
          },
        },
      },
      start: {
        importProtection: {
          behavior: 'mock',
          mockAccess: 'off',
          allowImport: (info) => info.specifier.includes('allowed'),
        },
      },
    })
  const outcome = async (built: StartBuild) => ({
    read: (await built.client.run(`return entry.read()`)).result,
    reported: importersIn(built, 'client'),
    where: built.client.where('MARK_DENIED'),
  })
  const expected = {
    read: ['MARK_ALLOWED', 'mock'],
    reported: ['src/entry.ts'],
    where: 'nowhere',
  }
  const first = await build()
  expect(await outcome(first)).toEqual(expected)
  const moved = `${first.root}-moved`
  await rename(first.root, moved)
  try {
    expect(await outcome(await build())).toEqual(expected)
  } finally {
    await rename(moved, first.root)
  }
})
