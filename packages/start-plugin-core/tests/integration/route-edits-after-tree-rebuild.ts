/**
 * The route-tree-rebuild edit scenario on Vite and Rsbuild dev servers: a
 * route's loader edited around route tree rebuilds shows each edit on the open
 * page. Found by the compiler soak on Rsbuild.
 */
import { expect } from 'vitest'
import {
  errorsOutsideReloads,
  hmrSyncModule,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { openTestPage } from '../test-page'
import { reactApp } from './hydrate-dev-edits'
import type { BrowserPage } from '@tanstack/compiler-test-utils/browser'

export const loaderRoute = (token: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/with-loader')({
  loader: async () => ({ probe: '${token}' }),
  component: Page,
})
function Page() {
  const data = Route.useLoaderData()
  return <p data-probe="loader">{data.probe}</p>
}
`

const childRoute = (path: string, text: string) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('${path}')({
  component: () => <p data-probe="child">${text}</p>,
})
`

export const treeRebuildApp = {
  ...reactApp,
  'src/hmr-sync.ts': hmrSyncModule,
  'harness/client-entry.ts': `import '../src/hmr-sync'\n${reactApp['harness/client-entry.ts']}`,
  'src/routes/index.tsx': `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: () => <p>index</p> })
`,
  'src/routes/with-loader.tsx': loaderRoute('probe-loader-v0'),
  'src/routes/renamed.tsx': childRoute('/renamed', 'renamed-route'),
}

export interface TreeRebuildServer {
  url: string | undefined
  edit: (files: Record<string, string | null>) => Promise<unknown>
  rename: (from: string, to: string) => Promise<void>
  settled: () => Promise<void>
  settlePage: (page: BrowserPage, inFlight: () => number) => Promise<void>
}

/**
 * A document Vite's client was told to reload may fail to fetch the renamed
 * route's old file (`errorsOutsideReloads`).
 */
export async function editLoaderAroundTreeRebuilds(
  server: TreeRebuildServer,
): Promise<{ loader: BrowserPage; visit: BrowserPage }> {
  const open = async (url: string) => {
    const page = await openTestPage(`${server.url}${url}`)
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    return page
  }
  const loader = await open('/with-loader')
  const inFlight = trackRequests(loader)
  const loaderErrors = errorsOutsideReloads(loader)
  await loader.waitForText('probe-loader-v0', {
    selector: '[data-probe=loader]',
  })
  const visit = await open('/')
  const visitErrors = errorsOutsideReloads(visit)
  let shown = 'probe-loader-v0'
  const loaderShows = async (token: string) => {
    await server.edit({ 'src/routes/with-loader.tsx': loaderRoute(token) })
    await loader.waitForText(token, {
      selector: '[data-probe=loader]',
      timeout: 20_000,
    })
    shown = token
  }
  const visits = async (url: string, text: string) => {
    await visit.page.goto(`${server.url}${url}`)
    await visit.waitForText(text, { selector: '[data-probe=child]' })
    await visit.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
  }
  const treeChange = async (edit: () => Promise<unknown>) => {
    await edit()
    await server.settlePage(loader, inFlight)
    await loader.waitForText(shown, { selector: '[data-probe=loader]' })
  }

  await loaderShows('probe-loader-v1')
  await treeChange(() =>
    server.edit({
      'src/routes/added.tsx': childRoute('/added', 'added-route'),
    }),
  )
  await visits('/added', 'added-route')
  await loaderShows('probe-loader-v2')
  await treeChange(async () => {
    await server.rename('src/routes/renamed.tsx', 'src/routes/renamed-2.tsx')
    await server.settled()
    return server.edit({
      'src/routes/renamed-2.tsx': childRoute('/renamed-2', 'renamed-route'),
    })
  })
  await visits('/renamed-2', 'renamed-route')
  await loaderShows('probe-loader-v3')

  expect(loaderErrors()).toEqual([])
  expect(visitErrors()).toEqual([])
  return { loader, visit }
}
