/**
 * Configuration errors (`getConfig`, `tsr.config.json`) and run errors fail
 * once, as the thrown error, printing nothing; an invalid option is named with
 * its problem (SPEC P14).
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect } from 'vitest'
import { captureDiagnostics } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { Generator, getConfig } from '../src'
import { configOf, fileRoute, rootRoute } from './app'
import { test } from './test'
import type { Config } from '../src'

async function failure(run: () => unknown) {
  const { result: error, diagnostics } = await captureDiagnostics(async () => {
    try {
      await run()
    } catch (error) {
      return error as Error
    }
    return undefined
  })
  return { error, printed: diagnostics.map((d) => d.text) }
}

describe('generator configuration errors', () => {
  test('an invalid option fails naming it, once', async ({ createApp }) => {
    const root = await createApp({})
    const { error, printed } = await failure(() =>
      getConfig({ quoteStyle: 'backtick' } as unknown as Partial<Config>, root),
    )
    expect(error).toBeInstanceOf(Error)
    expect(error!.name).toBe('Error')
    expect(error!.message).toMatch(/^\[tanstack-router\] Invalid router/)
    expect(error!.message).toMatch(/\n {2}quoteStyle: /)
    expect(printed).toEqual([])
  })

  test('an invalid option of tsr.config.json fails naming it and the file', async ({
    createApp,
  }) => {
    const root = await createApp({
      'tsr.config.json': JSON.stringify({ quoteStyle: 'backtick' }),
    })
    const { error } = await failure(() => getConfig({}, root))
    expect(error!.message).toMatch(/\n {2}quoteStyle: /)
    expect(error!.message).toContain('tsr.config.json')
  })

  test('a tsr.config.json that cannot be read fails with its read error', async ({
    createApp,
  }) => {
    const root = await createApp({ 'tsr.config.json/x': '' })
    const { error } = await failure(() => getConfig({}, root))
    expect((error as NodeJS.ErrnoException).code).toBe('EISDIR')
  })

  test.for(['[]', 'null', '"src/routes"'])(
    'a tsr.config.json holding %s fails naming the file',
    async (json, { createApp }) => {
      const root = await createApp({ 'tsr.config.json': json })
      const { error } = await failure(() => getConfig({}, root))
      expect(error!.message).toBe(
        `[tanstack-router] ${path.join(root, 'tsr.config.json')} must hold an object of options.`,
      )
    },
  )
})

describe('a run that fails', () => {
  test('a route group configuration file fails the run once, printing nothing', async ({
    createApp,
  }) => {
    const root = await createApp({
      'src/routes/__root.tsx': rootRoute(),
      'src/routes/(group).tsx': fileRoute('/', `{ component: () => 'x' }`),
    })
    const config = configOf(root, { disableLogging: false })
    await writeFile(path.join(root, 'src/routes/(group).index.tsx'), '')
    const { error, printed } = await failure(() =>
      new Generator({ config, root }).run(),
    )
    expect(error!.message).toContain('route group')
    expect(printed).toEqual([])
  })

  // An absent default export would be an empty subtree: the directory's
  // routes would leave the tree without a word.
  test.for([
    ['without a default export', 'export const typo = []\n'],
    ['whose default export is no array', 'export default {}\n'],
  ] as const)(
    'a __virtual.ts %s fails the run naming the file',
    async ([_, content], { createApp }) => {
      const root = await createApp({
        'src/routes/__root.tsx': rootRoute(),
        'src/routes/posts/__virtual.ts': content,
        'src/routes/posts/p.tsx': fileRoute('/posts/p'),
      })
      const { error } = await failure(() =>
        new Generator({ config: configOf(root), root }).run(),
      )
      expect(error!.message).toMatch(
        /^\[tanstack-router\] Invalid default export of .*posts[\\/]__virtual\.ts /,
      )
    },
  )
})
