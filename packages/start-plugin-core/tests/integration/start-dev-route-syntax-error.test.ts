/**
 * A route file that stops parsing and parses again on Vite dev: the page keeps
 * what it shows under Vite's overlay, without a reload, and the fix shows in
 * place (SPEC J3.3). Found by the HMR fuzzer.
 */
import react from '@vitejs/plugin-react'
import { describe, expect, test } from 'vitest'
import {
  hmrSyncModule,
  settlePage,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { reactApp } from './hydrate-dev-edits'

const rootRoute = (text: string, broken = false) =>
  `import { HeadContent, Outlet, Scripts, createRootRoute, useHydrated } from '@tanstack/react-router'
export const Route = createRootRoute({ component: Root })
function Root() {
  const hydrated = useHydrated()
  return (
    <html>
      <head>
        <HeadContent />
      </head>
      <body>
        <p data-probe="root">${text}</p>
        <div id="app"><Outlet /></div>
        <span data-testid="hydrated">{hydrated ? 'hydrated' : 'hydrating'}</span>
        <Scripts />
      </body>
    </html>
  )
}
${broken ? 'const = ;\n' : ''}`

const aboutRoute = (text: string, broken = false) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/about')({ component: About })
function About() {
  return <p data-probe="about">${text}</p>
}
${broken ? 'const = ;\n' : ''}`

const indexRoute = (text: string, broken = false) =>
  `import { createFileRoute } from '@tanstack/react-router'
export const Route = createFileRoute('/')({ component: Index })
function Index() {
  return <p data-probe="index">${text}</p>
}
${broken ? 'const = ;\n' : ''}`

const app = {
  ...reactApp,
  'src/hmr-sync.ts': hmrSyncModule,
  'harness/client-entry.ts': `import '../src/hmr-sync'\n${reactApp['harness/client-entry.ts']}`,
  'src/routes/__root.tsx': rootRoute('root-v1'),
  'src/routes/index.tsx': indexRoute('index-v1'),
  'src/routes/about.tsx': aboutRoute('about-v1'),
}

describe('Vite dev, Start: a route file that stops parsing, then parses again', () => {
  test('the root route: the page keeps what it shows, and the fix shows in place', async () => {
    const server = await startDevServer({
      start: {},
      browser: true,
      plugins: [react()],
      files: app,
    })
    const page = await openTestPage(server.url!)
    const inFlight = trackRequests(page)
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    await page.waitForText('root-v1', { selector: '[data-probe=root]' })

    await server.edit({ 'src/routes/__root.tsx': rootRoute('root-v2', true) })
    await page.page.waitForSelector('vite-error-overlay', { timeout: 20_000 })
    expect(page.loads(), 'the page reloaded while the file was broken').toBe(1)
    await page.waitForText('root-v1', { selector: '[data-probe=root]' })

    await server.edit({ 'src/routes/__root.tsx': rootRoute('root-v3') })
    await settlePage(server, page, inFlight)
    await page.waitForText('root-v3', {
      selector: '[data-probe=root]',
      timeout: 20_000,
    })
    expect(page.loads()).toBe(1)
  })

  test('another route: the page keeps what it shows, and the fixed route shows when navigated to', async () => {
    const server = await startDevServer({
      start: {},
      browser: true,
      plugins: [react()],
      files: app,
    })
    const page = await openTestPage(server.url!)
    const inFlight = trackRequests(page)
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    await page.waitForText('index-v1', { selector: '[data-probe=index]' })

    await server.edit({
      'src/routes/about.tsx': aboutRoute('about-v2', true),
    })
    await page.page.waitForSelector('vite-error-overlay', { timeout: 20_000 })
    expect(page.loads(), 'the page reloaded while the file was broken').toBe(1)
    await page.waitForText('index-v1', { selector: '[data-probe=index]' })

    await server.edit({ 'src/routes/about.tsx': aboutRoute('about-v3') })
    await settlePage(server, page, inFlight)
    await page.waitForText('index-v1', { selector: '[data-probe=index]' })
    await page.page.evaluate(() =>
      (window as any).__TSR_ROUTER__.navigate({ to: '/about' }),
    )
    await page.waitForText('about-v3', {
      selector: '[data-probe=about]',
      timeout: 20_000,
    })
    expect(page.loads()).toBe(1)
  })

  // Vite reloads when a failed update is within an import cycle, landing on the
  // 500 page; the chunk does not import the route module.
  test('the route on the page: the page keeps what it shows, and the fix shows in place', async () => {
    const server = await startDevServer({
      start: {},
      browser: true,
      plugins: [react()],
      files: app,
    })
    const page = await openTestPage(server.url!)
    const inFlight = trackRequests(page)
    await page.waitForText('hydrated', { selector: '[data-testid=hydrated]' })
    await page.waitForText('index-v1', { selector: '[data-probe=index]' })

    await server.edit({
      'src/routes/index.tsx': indexRoute('index-v2', true),
    })
    await page.page.waitForSelector('vite-error-overlay', { timeout: 20_000 })
    await page.waitForText('index-v1', { selector: '[data-probe=index]' })

    await server.edit({ 'src/routes/index.tsx': indexRoute('index-v3') })
    await settlePage(server, page, inFlight)
    await page.waitForText('index-v3', {
      selector: '[data-probe=index]',
      timeout: 20_000,
    })
    expect(page.loads(), 'the page reloaded').toBe(1)
  })
})
