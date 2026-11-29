/**
 * A lazy import of a `*.client.*` file (denied on the server, SPEC J6.1) is
 * reported only where the server renders it (`/lazy-client`, not `ssr: false`
 * `/explore`), and every page is still served.
 */
import { describe, expect, test } from 'vitest'
import { buildStart } from '../../build-start'
import { startServerEntryFiles } from '../../dev-server'
import {
  distinct,
  locationParts,
  rejection,
  violationRecorder,
  violationsOf,
} from '../../importProtection/start-apps'
import { routerFile } from '../../request-probe'
import {
  startBrowserStartDevServer as startDevServer,
  startBrowserRsbuildStartDevServer as startRsbuildStartDevServer,
} from './client-pages'
import { documentRoot, pageApp } from './hosts'
import type { ImportProtectionOptions } from '../../importProtection/public-types'
import type { Recorded } from '../../importProtection/start-apps'

const app = {
  ...startServerEntryFiles,
  'harness/client-entry.ts': pageApp['harness/client-entry.ts'],
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      jsx: 'react-jsx',
      paths: { '~/*': ['./src/*'] },
    },
    include: ['src'],
  }),
  'src/router.ts': routerFile('@tanstack/react-router'),
  'src/routes/__root.tsx': documentRoot,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>MARK_INDEX</p> })
`,
  // tanstack.com's src/routes/explore.tsx
  'src/routes/explore.tsx': `import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'

// Lazy load the entire game to keep it out of main bundle
const IslandExplorer = lazy(
  () => import('~/components/game/IslandExplorer.client'),
)

export const Route = createFileRoute('/explore')({
  ssr: false,
  component: ExplorePage,
  head: () => ({ meta: [{ title: 'MARK_EXPLORE_TITLE' }] }),
})

function LoadingScreen() {
  return <p>Preparing your voyage...</p>
}

function ExplorePage() {
  return (
    <ClientOnly>
      <Suspense fallback={<LoadingScreen />}>
        <IslandExplorer />
      </Suspense>
    </ClientOnly>
  )
}
`,
  'src/components/game/IslandExplorer.client.tsx': `export default function IslandExplorer() {
  return <p>island {window.location.pathname}</p>
}
`,
  'src/routes/lazy-client.tsx': `import { lazy, Suspense } from 'react'
import { createFileRoute } from '@tanstack/react-router'

const Widget = lazy(() => import('../components/Widget.client'))

export const Route = createFileRoute('/lazy-client')({ component: Page })

function Page() {
  return (
    <Suspense fallback={<p>loading</p>}>
      <Widget />
    </Suspense>
  )
}
`,
  'src/components/Widget.client.tsx': `export default function Widget() {
  return <p>widget {window.location.pathname}</p>
}
`,
}

const reportsOf = (recorded: Recorded) =>
  distinct(
    violationsOf(recorded).map(
      ({ environment, importer, specifier }) =>
        `${environment} ${locationParts(importer).file} ${specifier}`,
    ),
  )

const lazyReport =
  'server src/routes/lazy-client.tsx ../components/Widget.client'

async function request(url: string, pathname: string) {
  const response = await fetch(new URL(pathname, url))
  return { status: response.status, body: await response.text() }
}

const hosts = {
  vite: async (importProtection: ImportProtectionOptions) => {
    const server = await startDevServer({
      start: { importProtection },
      files: app,
      config: { resolve: { tsconfigPaths: true } },
    })
    return { url: server.url!, root: server.root }
  },
  rsbuild: async (importProtection: ImportProtectionOptions) => {
    const server = await startRsbuildStartDevServer({
      // Start serves the pages, not an HTML template.
      config: { tools: { htmlPlugin: false } },
      start: { importProtection },
      files: app,
    })
    return { url: server.url!, root: server.root }
  },
}

describe.each(['vite', 'rsbuild'] as const)('%s dev', (host) => {
  describe.each(['error', 'mock'] as const)('behavior: %s', (behavior) => {
    test('only the server-rendered lazy .client import is reported, and every page is served', async () => {
      const recorder = violationRecorder({ behavior })
      const { url, root } = await hosts[host](recorder.importProtection)

      const index = await request(url, '/')
      const explore = await request(url, '/explore')
      const lazyClient = await request(url, '/lazy-client')
      const indexAgain = await request(url, '/')

      expect(index.status).toBe(200)
      expect(index.body).toContain('MARK_INDEX')
      expect(explore.status).toBe(200)
      expect(explore.body).toContain('MARK_EXPLORE_TITLE')
      expect(lazyClient.status).toBe(200)
      expect(indexAgain.status).toBe(200)
      expect(indexAgain.body).toContain('MARK_INDEX')
      expect(reportsOf({ root, violations: recorder.violations })).toEqual([
        lazyReport,
      ])
    })
  })
})

describe.each(['vite', 'rsbuild'] as const)('%s build', (bundler) => {
  test('the build fails on the server-rendered lazy .client import only', async () => {
    const {
      'harness/client-entry.ts': _client,
      'harness/server-entry.ts': _server,
      ...files
    } = app
    const error = await rejection(
      buildStart({
        bundler,
        files: { ...files, 'src/entry.ts': `export {}\n` },
        entry: 'src/entry.ts',
        ...(bundler === 'vite' && {
          viteConfig: { resolve: { tsconfigPaths: true } },
        }),
      }),
    )
    expect(reportsOf(error)).toEqual([lazyReport])
  })
})
