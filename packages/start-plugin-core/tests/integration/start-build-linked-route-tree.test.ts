/**
 * A Start build whose `generatedRouteTree` is in a linked directory still gives
 * the client the route tree without its server-only routes (SPEC J2.15); a
 * linked route tree file the generator replaced leaves its former target a
 * module of its own.
 */
import { describe, expect, test } from 'vitest'
import { startBundlers } from '../build-harness'
import { buildStart } from '../build-start'

const RP = '@tanstack/react-router'

describe.each(startBundlers)('a %s build', (bundler) => {
  test.each([
    { name: 'the linked directory', tree: 'alias' },
    {
      name: 'a directory not created yet under the link',
      tree: 'alias/generated',
    },
  ])(
    'with the route tree in $name leaves a server-only route out of the client',
    async ({ tree }) => {
      const build = await buildStart({
        bundler,
        viteConfigFile: bundler === 'vite',
        start: { router: { generatedRouteTree: `${tree}/routeTree.gen.ts` } },
        symlinks: { 'src/alias': 'src/actual' },
        files: {
          'src/actual/.keep': '',
          'src/routes/__root.tsx': `import { Outlet, createRootRoute } from '${RP}'
export const Route = createRootRoute({ component: () => <Outlet /> })
`,
          'src/routes/index.tsx': `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
          'src/routes/api.tsx': `import { createFileRoute } from '${RP}'
;(globalThis as any).apiModule = 'MARK_API_MODULE'
export const Route = createFileRoute('/api')({
  server: { handlers: { GET: () => new Response('MARK_HANDLER') } },
})
`,
          'src/router.ts': `import { createRouter } from '${RP}'
import { routeTree } from './${tree}/routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
          'src/entry.ts': `export { routeTree } from './${tree}/routeTree.gen'\n`,
        },
        entry: 'src/entry.ts',
      })
      expect(build.client.where('MARK_PAGE')).not.toBe('nowhere')
      expect(build.client.where('MARK_API_MODULE')).toBe('nowhere')
      expect(build.client.where('MARK_HANDLER')).toBe('nowhere')
    },
  )

  test('with the route tree file a link the generator replaces, the former target is its own module on the client', async () => {
    const build = await buildStart({
      bundler,
      viteConfigFile: bundler === 'vite',
      symlinks: { 'src/routeTree.gen.ts': 'src/other.ts' },
      files: {
        'src/other.ts': `export const NAME = 'MARK_OTHER'\n`,
        'src/routes/__root.tsx': `import { Outlet, createRootRoute } from '${RP}'
export const Route = createRootRoute({ component: () => <Outlet /> })
`,
        'src/routes/index.tsx': `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/')({ component: () => <p>MARK_PAGE</p> })
`,
        'src/router.ts': `import { createRouter } from '${RP}'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
        'src/entry.ts': `export { routeTree } from './routeTree.gen'
export { NAME } from './other'
`,
      },
      entry: 'src/entry.ts',
    })
    expect((await build.client.run(`return entry.NAME`)).result).toBe(
      'MARK_OTHER',
    )
    expect(build.client.where('MARK_PAGE')).not.toBe('nowhere')
  })
})
