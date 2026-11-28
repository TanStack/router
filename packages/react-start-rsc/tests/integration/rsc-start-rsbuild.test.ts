/**
 * Start with RSC on Rsbuild (`rsc-app.ts`: Start's Rsbuild plugin, its RSC
 * layer and `react-server-dom-rspack`): which entry of a dependency each
 * environment runs (SPEC J4.3, J4.16), and an edit of a route module that
 * declares the server function its loader and page call (SPEC J3.6). The
 * Vite counterparts are rsc-start-dev.test.ts and rsc-start-hmr.test.ts.
 *
 * A component edit keeping state (the other half of J3.6, with React
 * Refresh from `@rsbuild/plugin-react`) is in rsc-start-hmr.test.ts.
 */
import { aroundAll, describe, expect, test } from 'vitest'
import {
  errorsOf,
  openRscRsbuildDevServer,
  visit,
  waitForHydration,
} from './rsc-app'
import { blankPage, openRscPage } from './rsc-serial'
import { callFromPage, envMarkerFiles } from './rsc-start-page'
import type { RsbuildDevServer } from '@tanstack/compiler-test-utils/rsbuild-dev-server'

/**
 * `/edit`: a server fn whose handler returns `MARK_HANDLER_*`, the loader
 * and the page calling it, and the page's label `MARK_LABEL_*`.
 */
const editRoute = (
  version: string,
) => `import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useState } from 'react'
const greet = createServerFn().handler(async () => 'MARK_HANDLER_${version}')
export const Route = createFileRoute('/edit')({
  loader: () => greet(),
  component: Page,
})
function Page() {
  const label = Route.useLoaderData()
  const [called, setCalled] = useState('')
  return (
    <main>
      <p data-testid="label">MARK_LABEL_${version} {label}</p>
      <p data-testid="called">called {called}</p>
      <button data-testid="call" onClick={() => greet().then(setCalled)}>call</button>
    </main>
  )
}
`

describe('Rsbuild dev with RSC', () => {
  let server: RsbuildDevServer

  aroundAll(async (runSuite) => {
    server = await openRscRsbuildDevServer({
      browser: true,
      files: {
        ...envMarkerFiles,
        'src/routes/edit.tsx': editRoute('V1'),
      },
    })
    try {
      await runSuite()
    } finally {
      await server.close()
    }
  })

  // J4.3, J4.16: the provider runs the handler with `react-server` and
  // initialises the package once, whether SSR or the browser calls it; SSR's
  // own code gets `default`, the browser `browser`, and the client output
  // has no other environment's entry.
  test('each environment runs its own entry of a dependency; the provider runs the handler', async () => {
    expect(server.errors).toEqual([])
    const page = await openRscPage(server, '/env')
    await page
      .locator('[data-testid=label]', {
        hasText: /ssr MARK_DEFAULT provider MARK_REACT_SERVER:1/,
      })
      .waitFor()
    await waitForHydration(page)
    await callFromPage(page, /called MARK_REACT_SERVER:1/)
    await page.locator('[data-testid=where]').click()
    await page
      .locator('[data-testid=browser]', { hasText: /browser MARK_BROWSER/ })
      .waitFor()
    const client = Object.values(await server.outputs('client')).join('\n')
    expect({
      browser: client.includes('MARK_BROWSER'),
      server: /MARK_REACT_SERVER|MARK_DEFAULT/.test(client),
    }).toEqual({ browser: true, server: false })
    expect(errorsOf(page)).toEqual([])
  })

  // J3.6 (#7618) on Rsbuild's RSC layer: after an edit of
  // the handler of a route module's server fn, the page applies the hot
  // update (its loader runs the new handler) and the next call runs it,
  // without a full reload; the client's hot update never has the handler.
  test('a handler edit reaches the loader and the next call, without a full reload', async () => {
    const page = await blankPage()
    let loads = 0
    page.on('load', () => loads++)
    await visit(page, server, '/edit')
    await page
      .locator('[data-testid=label]', {
        hasText: /MARK_LABEL_V1 MARK_HANDLER_V1/,
      })
      .waitFor()
    await waitForHydration(page)
    await callFromPage(page, /called MARK_HANDLER_V1/)

    await server.edit({ 'src/routes/edit.tsx': editRoute('V2') })
    expect(server.errors).toEqual([])
    await page
      .locator('[data-testid=label]', { hasText: /MARK_HANDLER_V2/ })
      .waitFor()
    await callFromPage(page, /called MARK_HANDLER_V2/)
    expect(loads).toBe(1)
    const update = Object.values(await server.hotUpdates('client')).join('\n')
    expect({
      label: update.includes('MARK_LABEL_V2'),
      handler: update.includes('MARK_HANDLER_V2'),
    }).toEqual({ label: true, handler: false })
    expect(errorsOf(page)).toEqual([])
  })
})
