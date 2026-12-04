/**
 * Dev edits of Start factory modules on a real Vite dev server and page: the
 * dev server invalidates what the edit changed. Each row has a host of its own,
 * since an edit changes the running app.
 */
import { beforeAll, describe, expect, test } from 'vitest'
import { closeAfterAll } from '../file-end'
import { factoryEdits } from '../compiler-inputs'
import {
  createStartHost,
  fromPage,
  settle,
  throwsError,
} from '../regression-helpers'
import type { PageSettled, StartHost } from '../regression-helpers'

const editDirs = {
  reexportChain: 'src/edits/reexport-chain',
  aliasedEnvOnly: 'src/edits/aliased-env-only',
}
const inDir = (dir: string, files: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(files).map(([file, code]) => [`${dir}/${file}`, code]),
  )

const aliasedEnvOnlyFiles = {
  ...inDir(editDirs.aliasedEnvOnly, factoryEdits.aliasedEnvOnly.files),
  'src/routes/edit-probe.ts': `import { createFileRoute } from '@tanstack/react-router'
import { serverFn } from '../edits/aliased-env-only/module'
export const Route = createFileRoute('/edit-probe')({
  server: {
    handlers: {
      GET: async () => {
        try {
          return Response.json({ value: await serverFn() })
        } catch (error) {
          return Response.json({ thrown: { name: error.name, message: error.message } })
        }
      },
    },
  },
})
`,
}

function describeHost(files: Record<string, string>) {
  let host: StartHost
  const openHost = closeAfterAll()
  beforeAll(async () => {
    host = await openHost(() => createStartHost({ files }))
  }, 60_000)
  beforeAll(async () => {
    await host.page()
  }, 60_000)
  return () => host
}

describe('dev edits', () => {
  async function editAndImport(
    started: StartHost,
    dir: string,
    files: Record<string, string>,
  ) {
    await started.edit(inDir(dir, files))
    return started.host.importServer(`/${dir}/module.tsx`, 'ssr')
  }

  // On main the importer keeps the old behaviour until it is edited or the
  // server restarts.
  describe('a re-export chain', () => {
    const editHost = describeHost(
      inDir(editDirs.reexportChain, factoryEdits.reexportChain.files),
    )
    test('a dev edit of a module a re-export chain ends in recompiles its importers', async () => {
      const started = editHost()
      const dir = editDirs.reexportChain
      const before = await started.host.importServer(`/${dir}/module.tsx`)
      expect(settle(before.myFn)).toBe('server-only-value')

      const after = await editAndImport(
        started,
        dir,
        factoryEdits.reexportChain.edit,
      )
      expect(settle(after.myFn)).toEqual(throwsError)
    })
  })

  describe('an aliased env-only factory', () => {
    const editHost = describeHost(aliasedEnvOnlyFiles)
    test('a dev edit of an aliased env-only factory recompiles the server fn that calls it', async () => {
      const started = editHost()
      const dir = editDirs.aliasedEnvOnly
      const callServerFn = async () =>
        fromPage(
          (await (
            await fetch(new URL('/edit-probe', started.host.dev.url))
          ).json()) as PageSettled,
        )

      expect(await callServerFn()).toBe('server-only-value')

      await started.edit(inDir(dir, factoryEdits.aliasedEnvOnly.edit))
      expect(await callServerFn()).toEqual(throwsError)
    })
  })

  async function inEditPage(
    started: StartHost,
    url: string,
    script: string,
    runOptions?: { fresh?: boolean },
  ) {
    const run = await started.run(
      `(async () => { const module = await import(${JSON.stringify(url)}); ${script} })()`,
      runOptions,
    )
    return run.result
  }

  // On main the page keeps calling a removed server fn, or the old client
  // behaviour, until a restart.
  describe('a factory module', () => {
    const editHost = describeHost({ 'src/edits/factory/.keep': '' })
    test('dev: editing a factory module recompiles its importers against the new code', async () => {
      const started = editHost()
      const dir = 'src/edits/factory'
      await started.edit({
        [`${dir}/b.ts`]: `import { createServerFn } from '@tanstack/react-start'
export const base = createServerFn()`,
        [`${dir}/c.ts`]: `export * from './b'`,
        // Not `./db.server`: after the edit the handler is client code, where
        // import protection denies a `.server` module.
        [`${dir}/db.ts`]: `export const db = { x: () => 'x' }\n`,
        [`${dir}/a.tsx`]: `import { base } from './c'
import { db } from './db'
export const fn = base.handler(async () => db.x())`,
      })
      expect(
        await inEditPage(
          started,
          `/${dir}/a.tsx`,
          'return { url: typeof module.fn.url, result: await module.fn() }',
        ),
      ).toEqual({ url: 'string', result: 'x' })
      await started.edit({
        [`${dir}/b.ts`]: `export const base = { handler: (fn: unknown) => fn }`,
      })
      expect(
        await inEditPage(
          started,
          `/${dir}/a.tsx`,
          `try {
  return { url: typeof module.fn.url, result: await module.fn() }
} catch (error) {
  return { url: typeof module.fn.url, threw: String(error && error.message) }
}`,
          { fresh: true },
        ),
      ).toEqual({ url: 'undefined', result: 'x' })
    })
  })

  describe('an export * of the Start package', () => {
    const editHost = describeHost({ 'src/edits/export-star/.keep': '' })
    test('dev: a server fn imported through an export * of the Start package compiles after an unrelated edit', async () => {
      const started = editHost()
      const dir = 'src/edits/export-star'
      const code = `import { createServerFn } from './start'
export const fn = createServerFn().handler(async () => 'secret-body')`
      await started.edit({
        [`${dir}/start.ts`]: `export * from '@tanstack/react-start'`,
        [`${dir}/other.ts`]: `export const x = 1`,
        [`${dir}/a.ts`]: code,
      })
      expect(await started.host.transform(`/${dir}/a.ts`)).not.toContain(
        'secret-body',
      )
      await started.edit({ [`${dir}/other.ts`]: `export const x = 2` })
      await started.edit({ [`${dir}/b.ts`]: code })
      expect(await started.host.transform(`/${dir}/b.ts`)).not.toContain(
        'secret-body',
      )
      expect(
        await inEditPage(started, `/${dir}/b.ts`, 'return await module.fn()'),
      ).toBe('secret-body')
    })
  })
})
