// Rsbuild RSC builds, cold and from the persistent cache: each layer's module of a shared file serves its own role (SPEC J4.1, J4.2, J4.17).
import { test } from 'vitest'
import { buildStart } from '../../build-start'
import { rsbuildRscLinks } from '../../start-plugins'
import { expectBothLayers, layersFiles } from './rsc-layers-app'

test.for([
  { kind: 'cold', builds: 1 },
  { kind: 'warm', builds: 2 },
])(
  'a $kind build: a server fn module and a client component of both layers serve each layer its role',
  async ({ builds }) => {
    const build = await buildStart({
      bundler: 'rsbuild',
      files: layersFiles,
      entry: 'src/entry.ts',
      symlinks: rsbuildRscLinks(),
      start: { rsc: { enabled: true } } as never,
      builds,
      rsbuildConfig: { performance: { buildCache: true } },
    })
    const { url } = await build.preview()
    await expectBothLayers(url, 'MARK_SHARED', 'box')
  },
)
