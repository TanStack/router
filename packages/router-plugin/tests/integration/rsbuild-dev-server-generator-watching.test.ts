/**
 * The route generator's watching on a running Rsbuild dev server: edits of
 * the virtual route config file and of a `__virtual.ts` file change the live
 * routes, and closing the dev server stops the generator.
 */
import { test } from 'vitest'
import {
  describeGeneratorWatching,
  expectRegistryChangeRecompilesRoute,
  expectVirtualRouteConfigEdit,
  expectVirtualSubtreeEdit,
} from '../generator-dev-scenarios'

describeGeneratorWatching('rsbuild')

// main: the file is in no bundle and the generator's own watcher reports only
// files created in the routes directory.
test('an edit of the virtual route config file changes the live routes', async () => {
  await expectVirtualRouteConfigEdit('rsbuild')
})

// main: the file is in no bundle and the config comes from jiti's cache.
test('an edit of a __virtual.ts file changes the live routes', async () => {
  await expectVirtualSubtreeEdit('rsbuild')
})

// A registry change without a file change re-plans the route file (SPEC J1.10,
// J2.13), at the real path a symlink resolves to.
test.each([false, true])(
  'a route added to the virtual route config is served as a route (symlinked: %s)',
  async (linked) => {
    await expectRegistryChangeRecompilesRoute('rsbuild', linked)
  },
)
