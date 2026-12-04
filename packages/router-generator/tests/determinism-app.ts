/** The app of `determinism.test.ts`, a fresh generation, and filesystem listing orders. */
import fs from 'node:fs'
import fsp, { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, vi } from 'vitest'
import {
  expectDiagnostic,
  findDiagnostics,
} from '@tanstack/compiler-test-utils/diagnostics'
import {
  captureDiagnostics,
  expectNoProblems,
} from '@tanstack/compiler-test-utils/diagnostic-channel'
import { Generator } from '../src'
import { configOf, fileRoute, lazyFileRoute, rootRoute } from './app'
import { recordInputs } from './consumer-inputs'
import { observeRouteTree } from './route-tree'
import type { RouteTreeHost } from './route-tree'

/** Routes that tie on everything but their names. */
export const files: Record<string, string> = {
  'src/routes/__root.tsx': rootRoute(),
  // A required J1.12 diagnostic exercises semantic diagnostic determinism.
  'src/routes/helper.tsx': 'export const helper = 1',
  'src/routes/index.tsx': fileRoute('/wrong'),
  'src/routes/about.tsx': fileRoute('/wrong'),
  'src/routes/posts.tsx': fileRoute('/wrong'),
  'src/routes/posts/index.tsx': fileRoute('/wrong'),
  'src/routes/posts/$postId.tsx': fileRoute('/wrong'),
  'src/routes/posts/$postId.lazy.tsx': lazyFileRoute('/wrong'),
  'src/routes/account/busy-guard.tsx': fileRoute('/wrong'),
  'src/routes/account/beta-features.tsx': fileRoute('/wrong'),
  'src/routes/account/alpha.tsx': fileRoute('/wrong'),
  'src/routes/_auth.tsx': fileRoute('/wrong'),
  'src/routes/_auth/login.tsx': fileRoute('/wrong'),
  'src/routes/_auth/signup.tsx': fileRoute('/wrong'),
  'src/routes/(marketing)/pricing.tsx': fileRoute('/wrong'),
  'src/routes/(marketing)/features.tsx': fileRoute('/wrong'),
}

const routeFiles = new Set(
  Object.keys(files).map((file) => path.posix.relative('src', file)),
)

export async function generateFresh(
  routeTreeHost: RouteTreeHost,
  root: string,
) {
  await rm(path.join(root, 'src'), { recursive: true, force: true })
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  recordInputs(root, files)
  const config = configOf(root, { disableLogging: false })
  const { diagnostics } = await captureDiagnostics(() =>
    new Generator({ config, root }).run(),
  )
  const diagnosticContract = {
    severity: 'warning' as const,
    file: 'src/routes/helper.tsx',
    root,
  }
  expectDiagnostic(diagnostics, diagnosticContract)
  const reported = findDiagnostics(diagnostics, diagnosticContract)
  expectNoProblems(
    diagnostics.filter((diagnostic) => !reported.includes(diagnostic)),
  )
  return {
    tree: await readFile(config.generatedRouteTree, 'utf8'),
    routes: await observeRouteTree(routeTreeHost, config.generatedRouteTree),
    // the file reported, not the wording
    diagnostics: [{ file: diagnosticContract.file }],
  }
}

/** What a generation means (SPEC J1.5, G4): routes, the app's lazy files, diagnostics. */
export function routeTreeSemantics({
  routes,
  diagnostics,
}: Awaited<ReturnType<typeof generateFresh>>) {
  return {
    routes: Object.fromEntries(
      Object.entries(routes).map(([id, route]) => [
        id,
        { ...route, lazy: route.lazy.filter((file) => routeFiles.has(file)) },
      ]),
    ),
    diagnostics,
  }
}

/** Runs `run` while `readdir` lists entries permuted by `order`; fails if nothing was listed. */
export async function withListingOrder<T>(
  order: <TEntry>(entries: Array<TEntry>) => Array<TEntry>,
  run: () => Promise<T>,
) {
  let listings = 0
  const permuted = <TEntry>(entries: Array<TEntry>) => {
    listings++
    return order(entries)
  }
  const readdir = fsp.readdir
  const readdirCallback = fs.readdir
  const readdirSync = fs.readdirSync
  const spies = [
    vi
      .spyOn(fsp, 'readdir')
      .mockImplementation((async (...args: Array<any>) =>
        permuted(
          await (readdir as (...args: Array<any>) => Promise<Array<any>>)(
            ...args,
          ),
        )) as unknown as typeof readdir),
    vi.spyOn(fs, 'readdir').mockImplementation(((...args: Array<any>) => {
      const done = args.pop() as (error: unknown, entries?: Array<any>) => void
      ;(readdirCallback as (...args: Array<any>) => void)(
        ...args,
        (error: unknown, entries?: Array<any>) =>
          done(error, entries && permuted(entries)),
      )
    }) as unknown as typeof readdirCallback),
    vi
      .spyOn(fs, 'readdirSync')
      .mockImplementation(((...args: Array<any>) =>
        permuted(
          (readdirSync as (...args: Array<any>) => Array<any>)(...args),
        )) as unknown as typeof readdirSync),
  ]
  syncBuiltinESMExports()
  try {
    const result = await run()
    expect(listings, 'directories the generation listed').toBeGreaterThan(0)
    return result
  } finally {
    for (const spy of spies) {
      spy.mockRestore()
    }
    syncBuiltinESMExports()
  }
}

export const listingOrders: Array<
  <TEntry>(entries: Array<TEntry>) => Array<TEntry>
> = [
  (entries) => entries,
  (entries) => [...entries].reverse(),
  (entries) => [...entries.slice(1), ...entries.slice(0, 1)],
]

export const workingDirectories = (root: string) => [
  root,
  path.join(root, 'other'),
  tmpdir(),
]

export async function inDirectory<T>(directory: string, run: () => Promise<T>) {
  const cwd = process.cwd()
  await mkdir(directory, { recursive: true })
  process.chdir(directory)
  try {
    return await run()
  } finally {
    process.chdir(cwd)
  }
}
