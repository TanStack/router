/**
 * The route asset rows (SPEC J2.22, J5.6, J5.7) in an Rsbuild build, with and
 * without `"sideEffects": false` (SPEC J2.8), and with a chunk splitting that
 * gives a module two lazy chunks share its own chunk.
 */
import { routeAssetsSuite } from './route-assets-cases'
import type { RsbuildConfig } from '@rsbuild/core'

const sharedLazyChunks = {
  splitChunks: {
    cacheGroups: {
      sharedLazy: {
        chunks: 'async',
        minChunks: 2,
        minSize: 0,
        priority: 10,
        reuseExistingChunk: true,
      },
    },
  },
} satisfies RsbuildConfig

routeAssetsSuite('rsbuild')
routeAssetsSuite('rsbuild', { sideEffects: false })
routeAssetsSuite('rsbuild', {
  sideEffects: false,
  label: 'and shared lazy modules in chunks of their own',
  rsbuildConfig: sharedLazyChunks,
})
routeAssetsSuite('rsbuild', { app: 'lazy boundaries' })
routeAssetsSuite('rsbuild', {
  app: 'lazy boundaries',
  label: 'and shared lazy modules in chunks of their own',
  rsbuildConfig: sharedLazyChunks,
})
