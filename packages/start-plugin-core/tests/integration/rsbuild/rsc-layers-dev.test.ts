/**
 * Rsbuild dev with RSC keeps the two layers' modules of a shared file apart,
 * so each serves its own role (SPEC J4.1, J4.2, J4.17), and an edit of the
 * file reaches both (SPEC G10).
 */
import { beforeAll, describe, test } from 'vitest'
import { closeAfterAll } from '../../file-end'
import { startRsbuildRscAppShared } from '../rsc-warning-app'
import {
  clientBox,
  expectBothLayers,
  layersFiles,
  sharedFns,
} from './rsc-layers-app'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

describe('Rsbuild dev with RSC: one file, a module in each layer', () => {
  let server: RsbuildDevServer
  const openServer = closeAfterAll()
  beforeAll(async () => {
    server = await openServer(() => startRsbuildRscAppShared(layersFiles))
  }, 60_000)

  test('a server fn module and a client component of both layers serve each layer its role', async () => {
    await expectBothLayers(server.url!, 'MARK_SHARED', 'box')
  })

  test('an edit of the server fn module reaches both layers', async () => {
    await server.edit({ 'src/shared/fns.ts': sharedFns('MARK_EDITED') })
    await expectBothLayers(server.url!, 'MARK_EDITED', 'box')
  })

  test('an edit of the client component reaches both layers', async () => {
    await server.edit({ 'src/shared/ClientBox.tsx': clientBox('edited') })
    await expectBothLayers(server.url!, 'MARK_EDITED', 'edited')
  })
})
