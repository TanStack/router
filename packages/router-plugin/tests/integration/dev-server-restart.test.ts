/**
 * A Vite dev server with inline plugins that restarts (`server.restart()`)
 * serves the app as before: a route added to the virtual route config
 * re-plans the route file (SPEC J1.10, J2.13).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import react from '@vitejs/plugin-react'
import { expect, test } from 'vitest'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { tanstackRouter } from '../../src/vite'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const virtualRouteConfig = (children: string) =>
  `import { index, rootRoute, route } from '@tanstack/virtual-file-routes'
export const routes = rootRoute('__root.tsx', [${children}])
`

test.each([
  { restart: false, listen: false },
  { restart: true, listen: false },
  { restart: true, listen: true },
])(
  'a route added to the virtual route config is served as a route (restarted first: $restart, listening: $listen)',
  async ({ restart, listen }) => {
    const server = await closeAtEnd(() =>
      createDevServer({
        dir: harnessDir,
        prefix: '.router-dev-restart-',
        listen,
        symlinks: workspacePackageLinks(['@tanstack/virtual-file-routes']),
        files: {
          'routes.ts': virtualRouteConfig(`index('index.tsx')`),
          'routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
          'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => 'MARK_INDEX' })
`,
          'routes/contact.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/contact')({
  component: () => 'MARK_CONTACT',
})
`,
        },
        plugins: [
          tanstackRouter({
            target: 'react',
            routesDirectory: './routes',
            generatedRouteTree: './routeTree.gen.ts',
            virtualRouteConfig: './routes.ts',
            autoCodeSplitting: true,
          }),
          react(),
        ],
      }),
    )
    await server.transform('/routes/index.tsx')
    if (restart) {
      await server.vite.restart()
    }
    expect(await server.transform('/routes/contact.tsx')).toContain(
      'MARK_CONTACT',
    )
    await server.write({
      'routes.ts': virtualRouteConfig(
        `index('index.tsx'), route('/contact', 'contact.tsx')`,
      ),
    })
    await expect
      .poll(() => server.transform('/routes/contact.tsx'), { timeout: 20_000 })
      .not.toContain('MARK_CONTACT')
  },
)
