/**
 * Code splitting in Vite's full-bundle dev mode (`experimental.bundledDev`,
 * SPEC §2.1, J2.13): the page renders, the split component loads on
 * navigation, and its edit hot-updates the page.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { closeAtEnd } from '@tanstack/compiler-test-utils/test-end'
import react from '@vitejs/plugin-react'
import { expect, test } from 'vitest'
import { openPage } from '@tanstack/compiler-test-utils/browser'
import { createDevServer } from '@tanstack/compiler-test-utils/dev-server'
import { tanstackRouter } from '../../src/vite'
import { indexHtml, mains } from '../route-hmr-page'

const harnessDir = path.dirname(fileURLToPath(import.meta.url))

const aboutRoute = (
  label: string,
) => `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({
  component: About,
})
function About() {
  return <p>{'${label}'}</p>
}
`

const files = {
  'index.html': indexHtml,
  'main.tsx': mains.react,
  'routes/__root.tsx': `import { createRootRoute, Link, Outlet } from '@tanstack/react-router'
export const Route = createRootRoute({
  component: () => (
    <div>
      <Link to="/about">about</Link>
      <Outlet />
    </div>
  ),
})
`,
  'routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({
  component: () => <p>MARK_HOME</p>,
})
`,
  'routes/about.tsx': aboutRoute('MARK_ABOUT_V1'),
}

const loadedScripts = (page: Awaited<ReturnType<typeof openPage>>) =>
  page.page.evaluate<Array<string>>(
    `performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname.slice(1))`,
  )

test('a split route renders, loads its component on demand and hot-updates in full-bundle dev', async () => {
  const server = await closeAtEnd(() =>
    createDevServer({
      dir: harnessDir,
      prefix: '.dev-full-bundle-',
      browser: true,
      bundledDev: { entry: 'index.html' },
      files,
      plugins: ({ root }) => [
        tanstackRouter({
          target: 'react',
          routesDirectory: path.join(root, 'routes'),
          generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
          autoCodeSplitting: true,
        }),
        react(),
      ],
    }),
  )
  const bundle = await server.clientBundle()
  const aboutChunks = Object.keys(bundle).filter((fileName) =>
    bundle[fileName]!.includes('MARK_ABOUT_V1'),
  )
  expect(aboutChunks.length).toBeGreaterThan(0)

  const page = await closeAtEnd(() => openPage(server.url!))
  await page.waitForText('MARK_HOME', { selector: '#app' })
  const atHome = await loadedScripts(page)
  await page.page.locator('a').first().click()
  await page.waitForText('MARK_ABOUT_V1', { selector: '#app' })
  const afterNavigation = await loadedScripts(page)
  expect({
    loadedAtHome: aboutChunks.filter((chunk) => atHome.includes(chunk)),
    loadedForAbout: aboutChunks.every((chunk) =>
      afterNavigation.includes(chunk),
    ),
  }).toEqual({ loadedAtHome: [], loadedForAbout: true })

  await server.edit({ 'routes/about.tsx': aboutRoute('MARK_ABOUT_V2') })
  await page.waitForText('MARK_ABOUT_V2', { selector: '#app' })
  expect({ loads: page.loads(), errors: page.errors }).toEqual({
    loads: 1,
    errors: [],
  })
})

// Full-bundle dev's watcher covers the bundle's files only (Vite 8.4.0 watches
// no root): the routes directory is watched for the generator (SPEC J1.10).
test('a route file created in full-bundle dev joins the route tree', async () => {
  const server = await closeAtEnd(() =>
    createDevServer({
      dir: harnessDir,
      prefix: '.dev-full-bundle-create-',
      bundledDev: { entry: 'index.html' },
      files,
      plugins: ({ root }) => [
        tanstackRouter({
          target: 'react',
          routesDirectory: path.join(root, 'routes'),
          generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
          autoCodeSplitting: true,
        }),
        react(),
      ],
    }),
  )
  await server.clientBundle()
  await server.write({
    'routes/contact.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/contact')({
  component: () => <p>MARK_CONTACT</p>,
})
`,
  })
  await expect
    .poll(() => server.read('routeTree.gen.ts'), { timeout: 10_000 })
    .toContain("'/contact'")
})

// (the same watcher: `tsr.config.json` is watched for the generator too)
test('a tsr.config.json edit in full-bundle dev applies to the route tree', async () => {
  const server = await closeAtEnd(() =>
    createDevServer({
      dir: harnessDir,
      prefix: '.dev-full-bundle-config-',
      bundledDev: { entry: 'index.html' },
      files: { ...files, 'tsr.config.json': '{}\n' },
      plugins: ({ root }) => [
        tanstackRouter({
          target: 'react',
          routesDirectory: path.join(root, 'routes'),
          generatedRouteTree: path.join(root, 'routeTree.gen.ts'),
          autoCodeSplitting: true,
        }),
        react(),
      ],
    }),
  )
  await server.clientBundle()
  await server.write({
    'tsr.config.json': `${JSON.stringify({ routeTreeFileHeader: ['// MARK_HEADER'] })}\n`,
  })
  await expect
    .poll(() => server.read('routeTree.gen.ts'), { timeout: 10_000 })
    .toContain('// MARK_HEADER')
})
