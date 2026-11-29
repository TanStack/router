/**
 * Route HMR in Start (forced `addHmr: true`): a dev edit of a route file
 * updates the page in place, and production builds carry no HMR API in the
 * client or server output (SPEC J3.7).
 */
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../test-page'
import { startBundlers } from '../build-harness'
import { buildStart } from '../build-start'
import { startDevServer } from '../dev-server'
import {
  reportedErrors,
  startRsbuildStartDevServer,
} from '../rsbuild-dev-server'

const hmrApi =
  /\b(?:import\.meta|__vite_ssr_import_meta__)\.(?:hot|webpackHot)\b|\bmodule\.hot\b/

function hmrApisIn(modules: Array<string>) {
  return modules.flatMap((code) =>
    [...code.matchAll(new RegExp(hmrApi, 'g'))].map((match) => match[0]),
  )
}

const pageRoute = (
  version = '',
) => `import { createFileRoute } from '@tanstack/react-router'
function Page() {
  return <p>{'MARK_PAGE ' + Route.useLoaderData()}</p>
}
export const Route = createFileRoute('/')({
  loader: () => 'MARK_LOADER${version}',
  component: Page,
})
`

const files = {
  'src/routes/__root.tsx': `import { createRootRoute } from '@tanstack/react-router'
export const Route = createRootRoute()
`,
  'src/routes/index.tsx': pageRoute(),
  'src/router.ts': `import { routeTree } from './routeTree.gen'
export const getRouter = () => ({ routeTree })
`,
  'src/entry.ts': `export { getRouter } from './router'
export { renderPath } from '../harness/render'
`,
}

const routerFile = `import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
export const getRouter = () => createRouter({ routeTree })
`

describe("dev servers with Start's plugin hot-update the route (controls)", () => {
  test('Vite dev: an edit of the route loader shows in place, and the server environment gets no route HMR code', async () => {
    const server = await startDevServer({
      start: { vite: { installDevServerMiddleware: false } },
      browser: true,
      config: {
        optimizeDeps: {
          include: [
            'react',
            'react/jsx-dev-runtime',
            'react-dom',
            'react-dom/client',
            '@tanstack/react-router',
          ],
        },
      },
      plugins: [react()],
      files: {
        'index.html': `<!doctype html>
<html>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
        'src/main.tsx': `import { createRoot } from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { getRouter } from './router'
createRoot(document.getElementById('app')!).render(<RouterProvider router={getRouter()} />)
`,
        'src/router.ts': routerFile,
        'src/routes/__root.tsx': files['src/routes/__root.tsx'],
        'src/routes/index.tsx': pageRoute(),
      },
    })
    const page = await openTestPage(server.url!)
    await page.waitForText('MARK_PAGE MARK_LOADER', { selector: '#app' })
    await server.edit({ 'src/routes/index.tsx': pageRoute('_V2') })
    await page.waitForText('MARK_PAGE MARK_LOADER_V2', { selector: '#app' })
    expect(page.loads()).toBe(1)
    expect(page.errors).toEqual([])
    const ssr = await server.load('/src/routes/index.tsx', {
      environment: 'ssr',
      skip: /^\/@(?:vite|react-refresh)\b|^[^./]/,
    })
    expect(hmrApisIn(Object.values(ssr))).toEqual([])
  })

  test('Rsbuild dev: an edit of the route loader shows in place', async () => {
    const server = await startRsbuildStartDevServer({
      hmr: true,
      browser: true,
      config: {
        tools: {
          htmlPlugin: false,
        },
      },
      files: {
        'harness/client-entry.ts': `import { createElement } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { StartClient } from '@tanstack/react-start/client'
hydrateRoot(document, createElement(StartClient))
`,
        'harness/server-entry.ts': `export { default } from '@tanstack/react-start/server-entry'\n`,
        'src/router.ts': routerFile,
        'src/routes/__root.tsx': `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
`,
        'src/routes/index.tsx': pageRoute(),
      },
    })
    expect(reportedErrors(server)).toEqual([])
    const page = await openTestPage(server.url!)
    await page.waitForText('MARK_PAGE MARK_LOADER', { selector: '#app' })
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    await server.write({ 'src/routes/index.tsx': pageRoute('_V2') })
    await server.settle()
    expect(reportedErrors(server)).toEqual([])
    await page.waitForText('MARK_PAGE MARK_LOADER_V2', { selector: '#app' })
    expect(page.loads()).toBe(1)
    expect(page.errors).toEqual([])
  })
})

describe.each(startBundlers)('%s production build', (bundler) => {
  test('the client and server outputs use no HMR API, and the page renders', async () => {
    const { client, ssr } = await buildStart({
      bundler,
      files,
      entry: 'src/entry.ts',
    })
    expect(hmrApisIn(client.chunks.map((chunk) => chunk.code))).toEqual([])
    expect(hmrApisIn(ssr.chunks.map((chunk) => chunk.code))).toEqual([])
    const { result } = await client.run(`const route = Object.values(
  entry.getRouter().routeTree.children,
).find((candidate) => candidate.options.id === '/')
return {
  loader: await route.options.loader(),
  page: await entry.renderPath(entry.getRouter().routeTree, '/'),
}`)
    expect(result).toEqual({
      loader: 'MARK_LOADER',
      page: expect.stringContaining('MARK_PAGE MARK_LOADER'),
    })
  })
})
