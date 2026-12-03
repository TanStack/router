/**
 * `allowImport` answers hold across dev-server edits, a removed and re-added
 * importer, and a callback that would answer otherwise: asked once per import
 * for the session (guide/import-protection.md "The `allowImport` Callback").
 */
import { describe, expect, test } from 'vitest'
import {
  runInClient,
  runViteClient,
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import { secretServerModule, settledAcrossTurn } from './hosts'
import { app } from './asset-query-app'
import type { ImportProtectionOptions } from '../../importProtection/public-types'

const compileTimeout = 120_000

/** A use of the denied file: the real value's text, or `mock`. */
const importer = (label: string) => `import { secret } from './secret.server'
export const use = () => {
  const value: unknown = secret()
  return typeof value === 'string' && value.startsWith('MARK_') ? value : 'mock'
}
export const label = '${label}'
`

/** The entry: the uses of `src/allowed.ts` (when `withAllowed`) and `src/plain.ts`. */
const entry = (
  withAllowed: boolean,
) => `${withAllowed ? `import { use as allowed } from './allowed'\n` : ''}import { use as plain } from './plain'
;(globalThis as any).uses = { ${withAllowed ? 'allowed, ' : ''}plain }
`

const files = app(entry(true), {
  'src/secret.server.ts': secretServerModule,
  'src/allowed.ts': importer('first'),
  'src/plain.ts': importer('first'),
})

const readScript = `const out = {}
for (const [name, use] of Object.entries(globalThis.uses)) {
  out[name] = use()
}
return out`

const edited = {
  'src/allowed.ts': importer('edited'),
  'src/plain.ts': importer('edited'),
}
const removed = { 'src/entry.ts': entry(false), 'src/allowed.ts': null }
const restored = {
  'src/allowed.ts': importer('restored'),
  'src/entry.ts': entry(true),
}

const expected = { allowed: 'MARK_SECRET', plain: 'mock' }

/** Allows `src/allowed.ts`, not `src/plain.ts` (the other way round after `flip`). */
function answering() {
  let flipped = false
  const asked: Array<string> = []
  const importProtection: ImportProtectionOptions = {
    behavior: 'mock',
    mockAccess: 'off',
    allowImport: (info) => {
      const file = info.importer.split('?')[0]!.split('/').pop()!
      asked.push(file)
      return file === 'allowed.ts'
        ? !flipped
        : file === 'plain.ts'
          ? flipped
          : false
    },
  }
  return {
    importProtection,
    asked,
    flip: () => {
      flipped = true
    },
  }
}

describe.each(['vite', 'rsbuild'] as const)('%s dev', (bundler) => {
  async function serve(
    importProtection: ImportProtectionOptions,
    files: Record<string, string>,
  ): Promise<{
    run: () => Promise<unknown>
    edit: (changes: Record<string, string | null>) => Promise<void>
  }> {
    if (bundler === 'vite') {
      const server = await startDevServer({
        browser: true,
        start: { importProtection },
        files,
      })
      return {
        run: async () =>
          (await runViteClient(server, '/src/router.ts', readScript)).result,
        edit: async (changes) => {
          await server.edit(changes)
          await server.idle()
        },
      }
    }
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      browser: true,
      hmr: false,
      files,
      start: { importProtection },
    })
    return {
      run: async () =>
        ((await runInClient(server, readScript)) as { result: unknown }).result,
      edit: async (changes) => {
        await settledAcrossTurn(server)
        await server.edit(changes)
        await settledAcrossTurn(server)
      },
    }
  }

  test('allowImport answers hold after edits, a removed and re-added importer, and a callback that would answer otherwise', async () => {
    const { importProtection, asked, flip } = answering()
    const { run, edit } = await serve(importProtection, files)
    const seen: Record<string, unknown> = { first: await run() }
    await edit(edited)
    seen.edited = await run()
    await edit(removed)
    seen.removed = await run()
    flip()
    await edit(restored)
    seen.restored = await run()
    expect(seen).toEqual({
      first: expected,
      edited: expected,
      removed: { plain: 'mock' },
      restored: expected,
    })
    // The denied file compiled under its own id is asked about itself.
    expect(asked.filter((file) => file !== 'secret.server.ts').sort()).toEqual([
      'allowed.ts',
      'plain.ts',
    ])
  })
  test("behavior 'error': an import allowImport allows by its importer gets the real module, as in a build, and the denied file is not asked about itself", async () => {
    const asked: Array<string> = []
    const importProtection: ImportProtectionOptions = {
      behavior: 'error',
      mockAccess: 'off',
      allowImport: (info) => {
        const file = info.importer.split('?')[0]!.split('/').pop()!
        asked.push(file)
        return file === 'allowed.ts'
      },
    }
    const { run } = await serve(
      importProtection,
      app(
        `import { use as allowed } from './allowed'
;(globalThis as any).uses = { allowed }
`,
        {
          'src/secret.server.ts': secretServerModule,
          'src/allowed.ts': importer('first'),
        },
      ),
    )
    expect(await run()).toEqual({ allowed: 'MARK_SECRET' })
    expect(asked).toEqual(['allowed.ts'])
  })
  test('a rejected allowImport is asked again at the next compile of the import', async () => {
    let calls = 0
    const importProtection: ImportProtectionOptions = {
      behavior: 'mock',
      mockAccess: 'off',
      allowImport: async (info) => {
        if (!info.importer.split('?')[0]!.endsWith('/allowed.ts')) {
          return false
        }
        calls++
        if (calls === 1) {
          throw new Error('policy read failed')
        }
        return true
      },
    }
    const { run, edit } = await serve(
      importProtection,
      app(
        `import { use as allowed } from './allowed'
;(globalThis as any).uses = { allowed }
`,
        {
          'src/secret.server.ts': secretServerModule,
          'src/allowed.ts': importer('first'),
        },
      ),
    )
    await run().catch(() => undefined)
    await edit({ 'src/allowed.ts': importer('edited') })
    expect(await run()).toEqual({ allowed: 'MARK_SECRET' })
    expect(calls).toBe(2)
  })
})
