/**
 * The route generator's watching on a running Vite dev server: edits of the
 * virtual route config file and of a `__virtual.ts` file change the live
 * routes, and closing the dev server stops the generator.
 */
import { test } from 'vitest'
import {
  describeGeneratorWatching,
  expectRegistryChangeRecompilesRoute,
  expectVirtualRouteConfigEdit,
  expectVirtualSubtreeEdit,
} from '../generator-dev-scenarios'

describeGeneratorWatching('vite')

// main: the generator drops the event (absolute vs configured relative path)
// and loads the config from jiti's cache.
test('an edit of the virtual route config file changes the live routes', async () => {
  await expectVirtualRouteConfigEdit('vite')
})

// main: the route tree keeps the subtree the dev server started with (jiti's
// module cache).
test('an edit of a __virtual.ts file changes the live routes', async () => {
  await expectVirtualSubtreeEdit('vite')
})

// A registry change without a file change re-plans the route file (SPEC J1.10,
// J2.13), at the real path a symlink resolves to.
test.each([false, true])(
  'a route added to the virtual route config is served as a route (symlinked: %s)',
  async (linked) => {
    await expectRegistryChangeRecompilesRoute('vite', linked)
  },
)
