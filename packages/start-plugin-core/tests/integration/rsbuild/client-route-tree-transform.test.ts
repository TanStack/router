// Rsbuild: an app transform of the route tree module runs once per client
// build that builds the module, never for a module restored from the cache.
import { expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { rsbuildEntries } from '../route-css-cases'
import type { RsbuildConfig, RsbuildPlugin } from '@rsbuild/core'

const files = {
  ...rsbuildEntries,
  'src/routes/__root.tsx': `import { Outlet, createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute({ component: () => <Outlet /> })
`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>index</p> })
`,
  'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({ component: () => <p>about</p> })
`,
}

/** The client route tree each transform call receives, one list per build. */
function observeRouteTree() {
  const builds: Array<Array<string>> = []
  const plugin: RsbuildPlugin = {
    name: 'test-observe-route-tree',
    setup(api) {
      const calls: Array<string> = []
      builds.push(calls)
      api.transform(
        { test: /[\\/]routeTree\.gen\.ts$/, environments: ['client'] },
        ({ code }) => {
          calls.push(code)
          return code
        },
      )
    },
  }
  return { builds, plugin }
}

async function transformCalls(
  builds: number,
  rsbuildConfig: RsbuildConfig = {},
): Promise<Array<Array<string>>> {
  const observed = observeRouteTree()
  await buildStart({
    bundler: 'rsbuild',
    builds,
    rsbuildConfig: { ...rsbuildConfig, plugins: [observed.plugin] },
    files,
  })
  return observed.builds
}

test('a transform of the client route tree runs once per build that builds the module, and not for a restored one', async () => {
  const [fresh] = await transformCalls(1)
  const [cold, warm] = await transformCalls(2, {
    performance: { buildCache: true },
  })
  expect(fresh).toHaveLength(1)
  expect(cold).toHaveLength(1)
  expect(warm).toHaveLength(0)
  expect(fresh![0]).toContain(`'/about'`)
  expect(cold![0]).toBe(fresh![0])
})

test('a build on the cache after a route was added runs the transform once, on the new tree', async () => {
  const observed = observeRouteTree()
  const cold = await buildStart({
    bundler: 'rsbuild',
    rsbuildConfig: {
      performance: { buildCache: true },
      plugins: [observed.plugin],
    },
    files,
  })
  await cold.rebuild({
    'src/routes/contact.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/contact')({ component: () => <p>contact</p> })
`,
  })
  const [first, second] = observed.builds
  expect(first).toHaveLength(1)
  expect(first![0]).not.toContain(`'/contact'`)
  expect(second).toHaveLength(1)
  expect(second![0]).toContain(`'/contact'`)
})
