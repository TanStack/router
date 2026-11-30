/**
 * Acceptance test 10 on Vite (Oxc's React Refresh, vite-plugin-solid):
 * start-dev-refresh-forms.ts. Rsbuild: start-dev-refresh-forms-rsbuild.test.ts.
 */
import react from '@vitejs/plugin-react'
import solid from 'vite-plugin-solid'
import { describe, test } from 'vitest'
import { openTestPage } from '../test-page'
import { startDevServer } from '../dev-server'
import { reactOptimizeDeps, solidApp } from './hydrate-dev-edits'
import {
  expectFormsKeepState,
  expectSolidRefCaptureEdits,
  formsApp,
  solidRefWidgets,
} from './start-dev-refresh-forms'

describe('Vite dev', () => {
  test('React: capitalised, lowercase, env-factory and cast env-factory components keep their state after an edit', async () => {
    const server = await startDevServer({
      start: {},
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
      files: formsApp,
    })
    const browser = await openTestPage(server.url!)
    await server.idle()
    await expectFormsKeepState(server, browser)
  })

  test('Solid: a Hydrate child with a ref and a reassigned capture shows an edit in place', async () => {
    const server = await startDevServer({
      start: {},
      framework: 'solid',
      browser: true,
      plugins: [solid({ ssr: true })],
      files: { ...solidApp, 'src/widgets.tsx': solidRefWidgets('v1') },
    })
    const browser = await openTestPage(server.url!)
    await browser.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await server.idle()
    await expectSolidRefCaptureEdits(server, browser)
  })
})
