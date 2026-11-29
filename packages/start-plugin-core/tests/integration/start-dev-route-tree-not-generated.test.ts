/**
 * A Start Vite dev server started while route generation fails: a module that
 * exports a `Route` fails with the generator's error instead of being served as
 * written, and compiles as a route once the file is fixed.
 */
import { expect, test } from 'vitest'
import { problems } from '@tanstack/compiler-test-utils/diagnostic-channel'
import { findDiagnostics } from '@tanstack/compiler-test-utils/diagnostics'
import { startDevServer, startServerEntryFiles } from '../dev-server'

const RP = '@tanstack/react-router'

const badRoute = (fixed: boolean) =>
  `import { createFileRoute } from '${RP}'
export const Route = createFileRoute('/bad')({ component: () => <p>bad</p> }${fixed ? ')' : ''}
`

test('a route is not served while generation has never succeeded, and is split once it does', async () => {
  const server = await startDevServer({
    start: {},
    listen: true,
    files: {
      ...startServerEntryFiles,
      'src/router.ts': `import { createRouter } from '${RP}'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`,
      'src/routes/__root.tsx': `import { Outlet, createRootRoute } from '${RP}'
export const Route = createRootRoute({ component: () => <Outlet /> })
`,
      'src/db.server.ts': `export const secret = () => 'MARK_DB'\n`,
      'src/routes/x.tsx': `import { createFileRoute } from '${RP}'
import { secret } from '../db.server'
export const Route = createFileRoute('/x')({
  component: () => <p>MARK_PAGE</p>,
  server: { handlers: { GET: () => new Response('MARK_SERVER' + secret()) } },
})
`,
      'src/nav.tsx': `import { Route } from './routes/x'
export const nav = () => Route.fullPath
`,
      'src/routeTree.gen.ts': `import { Route as rootRouteImport } from './routes/__root'
import { Route as XRouteImport } from './routes/x'
const XRoute = XRouteImport.update({ id: '/x', path: '/x', getParentRoute: () => rootRouteImport } as any)
export const routeTree = rootRouteImport.addChildren([XRoute] as any)
`,
      'src/routes/bad.tsx': badRoute(false),
    },
  })

  await expect(
    server.transform('/src/routes/x.tsx', 'client'),
  ).rejects.toThrow()
  expect((await server.fetch('/src/routes/x.tsx')).status).not.toBe(200)
  await server.fetch('/src/nav.tsx')
  await server.idle()
  const reported = problems(server.diagnostics)
  expect(reported.length).toBeGreaterThan(0)
  expect(
    findDiagnostics(reported, {
      severity: 'error',
      file: 'src/routes/bad.tsx',
      root: server.root,
    }),
  ).toEqual(reported)

  await server.edit({ 'src/routes/bad.tsx': badRoute(true) })
  const fixed = await server.transform('/src/routes/x.tsx', 'client')
  expect(fixed).not.toContain('MARK_SERVER')
  expect(fixed).not.toContain('MARK_PAGE')
})
