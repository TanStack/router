/** The route generator's watching in webpack dev (`webpack-dev-server`). */
import { test } from 'vitest'
import {
  expectRegistryChangeRecompilesRoute,
  expectRetargetedSymlinkServedAsRoute,
} from '../generator-dev-scenarios'

// A registry change without a file change re-plans the route file (SPEC J1.10,
// J2.13), at the real path a symlink resolves to.
test.each([false, true])(
  'a route added to the virtual route config is served as a route (symlinked: %s)',
  async (linked) => {
    await expectRegistryChangeRecompilesRoute('webpack', linked)
  },
)

// The real path is a registry key: a retargeted link changes the registry
// without a route tree change.
test('a route symlink pointed at another file serves that file as the route', async () => {
  await expectRetargetedSymlinkServedAsRoute('webpack')
})
