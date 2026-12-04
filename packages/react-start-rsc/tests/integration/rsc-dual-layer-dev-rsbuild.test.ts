/**
 * Rsbuild dev with RSC: a `'use client'` component both the route and a
 * server component render is a module of the `ssr` and the `rsc` layer,
 * exempt from import protection, so its `.client.ts` import is real in both
 * (SPEC J6.7), through a pulled route, edits, and a fresh start.
 */
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, test } from 'vitest'
import {
  dualLayerBase,
  dualLayerStart,
  expectRealLabels,
  ucRoute,
  ucServer,
} from './rsc-dual-layer-app'
import { startRscRsbuildDevServer } from './rsc-serial'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

async function page(server: RsbuildDevServer) {
  const response = await fetch(new URL('/uc', server.url))
  return { status: response.status, body: await response.text() }
}

// SPEC J6.7 (KNOWN-BUGS, fixed: "an exempt importer's denied import was denied after a rebuild")
test("Rsbuild dev with RSC: an exempt client component in both layers, through a route added while the server was stopped, its server component's use removed and restored, then the same after a fresh start", async () => {
  let server = await startRscRsbuildDevServer({
    browser: true,
    start: dualLayerStart,
    files: dualLayerBase,
  })
  // A pull: the tree on disk does not list the route at the next first compile
  await server.stop()
  for (const [file, content] of Object.entries(ucRoute)) {
    await writeFile(path.join(server.root, file), content)
  }
  server = await server.restart()
  await server.settle()
  expectRealLabels(
    await page(server),
    2,
    server.diagnostics,
    'a route added while the server was stopped shows both real labels once the generator rebuilt the tree',
  )
  const edit = async (withUse: boolean, checkpoint: string) => {
    const since = server.diagnostics.length
    await server.edit({ 'src/utils/ucServer.tsx': ucServer(withUse) })
    expectRealLabels(
      await page(server),
      withUse ? 2 : 1,
      server.diagnostics.slice(since),
      checkpoint,
    )
  }
  await edit(
    false,
    "then removing the server component's use keeps the route's real label",
  )
  await edit(
    true,
    "then restoring the server component's use shows both real labels",
  )
  server = await server.restart()
  expectRealLabels(
    await page(server),
    2,
    server.diagnostics,
    'a fresh start on the final source shows both real labels',
  )
  await edit(
    false,
    "after the fresh start, removing the server component's use keeps the route's real label",
  )
  await edit(
    true,
    "after the fresh start, restoring the server component's use shows both real labels",
  )
}, 180_000)

// SPEC J6.6, J6.7
describe('Rsbuild dev with RSC: allowImport for a client component in both layers', () => {
  test('a route added while the server was stopped shows both real labels once the generator rebuilt the tree', async () => {
    let server = await startRscRsbuildDevServer({
      browser: true,
      start: {
        importProtection: {
          behavior: 'error',
          allowImport: (info: { importer: string }) =>
            info.importer.endsWith('/ClientBox.tsx'),
        },
      },
      files: dualLayerBase,
    })
    await server.stop()
    for (const [file, content] of Object.entries(ucRoute)) {
      await writeFile(path.join(server.root, file), content)
    }
    server = await server.restart()
    await server.settle()
    expectRealLabels(await page(server), 2, server.diagnostics)
  })
})
