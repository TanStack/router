/**
 * A file a virtual route config names that does not exist fails the run naming
 * the file, as on main (SPEC J1); a running session keeps its last tree.
 */
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { expect } from 'vitest'
import {
  index,
  rootRoute as virtualRootRoute,
  route as virtualRoute,
} from '@tanstack/virtual-file-routes'
import {
  captureThrow,
  expectDiagnostic,
} from '@tanstack/compiler-test-utils/diagnostics'
import { Generator } from '../src'
import { configOf, fileRoute, rootRoute } from './app'
import { test } from './test'

const config = virtualRootRoute('__root.tsx', [
  virtualRoute('/dashboard', 'dashboard.tsx', [
    index('dash-index.tsx'),
    virtualRoute('/settings', 'settings.tsx'),
  ]),
])

test('a cold run whose virtual route config names a missing file fails naming the file', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/dash-index.tsx': fileRoute('/dashboard/'),
    'src/routes/settings.tsx': fileRoute('/dashboard/settings'),
  })
  const generator = new Generator({
    config: configOf(root, { virtualRouteConfig: config }),
    root,
  })
  expectDiagnostic(await captureThrow(() => generator.run()), {
    severity: 'error',
    file: 'src/routes/dashboard.tsx',
    root,
  })
})

test('a __virtual.ts subtree naming a missing file fails the run naming the file', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/admin/__virtual.ts': `import { defineVirtualSubtreeConfig, route } from '@tanstack/virtual-file-routes'

export default defineVirtualSubtreeConfig([route('/users', 'users.tsx')])
`,
  })
  const generator = new Generator({ config: configOf(root), root })
  expectDiagnostic(await captureThrow(() => generator.run()), {
    severity: 'error',
    file: 'src/routes/admin/users.tsx',
    root,
  })
})

// (`defineVirtualSubtreeConfig` takes the routes, a function returning them,
// or a promise of them)
test('a __virtual.ts subtree exporting a promise of its routes generates them', async ({
  createApp,
  routesOf,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/admin/__virtual.ts': `import { defineVirtualSubtreeConfig, route } from '@tanstack/virtual-file-routes'

export default defineVirtualSubtreeConfig(
  Promise.resolve([route('/users', 'users.tsx')]),
)
`,
    'src/routes/admin/users.tsx': fileRoute('/admin/users'),
  })
  const config = configOf(root)
  await new Generator({ config, root }).run()
  expect(await routesOf(config.generatedRouteTree)).toEqual({
    __root__: 'routes/__root.tsx',
    '/admin/users': 'routes/admin/users.tsx',
  })
})

test('in a running session, deleting a file the virtual route config names fails the batch and keeps the tree', async ({
  createApp,
}) => {
  const root = await createApp({
    'src/routes/__root.tsx': rootRoute(),
    'src/routes/dashboard.tsx': fileRoute('/dashboard'),
    'src/routes/dash-index.tsx': fileRoute('/dashboard/'),
    'src/routes/settings.tsx': fileRoute('/dashboard/settings'),
  })
  const resolved = configOf(root, { virtualRouteConfig: config })
  const generator = new Generator({ config: resolved, root })
  await generator.run()
  const tree = await readFile(resolved.generatedRouteTree, 'utf8')

  const dashboard = path.join(root, 'src/routes/dashboard.tsx')
  await rm(dashboard)
  expectDiagnostic(
    await captureThrow(() =>
      generator.run({ type: 'delete', path: dashboard }),
    ),
    { severity: 'error', file: 'src/routes/dashboard.tsx', root },
  )
  expect(await readFile(resolved.generatedRouteTree, 'utf8')).toBe(tree)
})
