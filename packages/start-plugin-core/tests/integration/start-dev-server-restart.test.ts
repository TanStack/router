/**
 * A Vite dev server with inline plugins that restarts (`server.restart()`) gets
 * the same Start plugin objects and serves the app as a dev server of its own.
 */
import { expect, test } from 'vitest'
import { workspacePackageLinks } from '@tanstack/compiler-test-utils/workspace-packages'
import { startDevServer } from '../dev-server'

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
    const server = await startDevServer({
      listen,
      start: {
        router: {
          virtualRouteConfig: './routes.ts',
          codeSplittingOptions: {
            defaultBehavior: [],
            splitBehavior: ({ routeId }) =>
              routeId === '/contact' ? [['component']] : undefined,
          },
        },
      },
      symlinks: workspacePackageLinks(['@tanstack/virtual-file-routes']),
      files: {
        'routes.ts': virtualRouteConfig(`index('index.tsx')`),
        'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => 'MARK_INDEX' })
`,
        'src/routes/contact.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/contact')({
  component: () => 'MARK_CONTACT',
})
`,
      },
    })
    await server.transform('/src/routes/index.tsx')
    if (restart) {
      await server.vite.restart()
    }
    expect(await server.transform('/src/routes/contact.tsx')).toContain(
      'MARK_CONTACT',
    )
    await server.write({
      'routes.ts': virtualRouteConfig(
        `index('index.tsx'), route('/contact', 'contact.tsx')`,
      ),
    })
    await expect
      .poll(() => server.transform('/src/routes/contact.tsx'), {
        timeout: 20_000,
      })
      .not.toContain('MARK_CONTACT')
  },
)
