/**
 * The route generator runs once per Start build, whatever number of
 * environments compiles it, and a later build in the same process generates the
 * routes added since.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from 'vitest'
import { buildStart } from '../build-start'
import type { StartBuildOptions } from '../build-harness'

test.each<{ name: string; options: Partial<StartBuildOptions> }>([
  {
    name: 'vite: a build whose config file gives the plugins generates the route tree once, and a second build the routes added since',
    options: { viteConfigFile: true },
  },
  {
    name: 'rsbuild: a build generates the route tree once for both environments, and a second build of the instance the routes added since',
    options: { bundler: 'rsbuild', samePlugins: true },
  },
])('$name', async ({ options }) => {
  let generations = 0
  const first = await buildStart({
    ...options,
    start: {
      router: {
        plugins: [
          {
            name: 'test:generations',
            onRouteTreeChanged: () => {
              generations++
            },
          },
        ],
      },
    },
    files: { 'entry.ts': `export const entry = 'MARK_ENTRY'\n` },
  })
  expect(generations).toBe(1)
  expect(first.client.where('MARK_ENTRY')).not.toBe('nowhere')
  generations = 0
  const second = await first.rebuild({
    'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({})
`,
  })
  expect(generations).toBe(1)
  const tree = await readFile(
    path.join(second.root, 'src/routeTree.gen.ts'),
    'utf8',
  )
  expect(tree).toContain(`path: '/about'`)
})

// Rsbuild dispatches no `onBeforeBuild` when a program drives the compiler
// itself.
test("rsbuild: a build through the instance's compiler generates the route tree, and a second one the routes added since", async () => {
  const first = await buildStart({
    bundler: 'rsbuild',
    rsbuildCompiler: true,
    files: { 'entry.ts': `export const entry = 'MARK_ENTRY'\n` },
  })
  expect(first.client.where('MARK_ENTRY')).not.toBe('nowhere')
  const second = await first.rebuild({
    'src/routes/about.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({})
`,
  })
  const tree = await readFile(
    path.join(second.root, 'src/routeTree.gen.ts'),
    'utf8',
  )
  expect(tree).toContain(`path: '/about'`)
})
