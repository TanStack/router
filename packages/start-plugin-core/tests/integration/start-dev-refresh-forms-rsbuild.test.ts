/**
 * Acceptance test 10 on Rsbuild (SWC's React Refresh, solid-refresh):
 * start-dev-refresh-forms.ts; its own file so each bundler's dev servers run
 * in their own worker.
 */
import { pluginReact } from '@rsbuild/plugin-react'
import { describe, expect, test } from 'vitest'
import { openTestPage } from '../test-page'
import {
  reportedErrors,
  startRsbuildStartDevServer,
} from '../rsbuild-dev-server'
import { solidApp } from './hydrate-dev-edits'
import { solidAppConfig } from './hydrate-pages'
import {
  expectFormsKeepState,
  expectSolidRefCaptureEdits,
  formsApp,
  solidRefWidgets,
} from './start-dev-refresh-forms'

describe('Rsbuild dev', () => {
  test('React: capitalised, lowercase, env-factory and cast env-factory components keep their state after an edit', async () => {
    const server = await startRsbuildStartDevServer({
      hmr: true,
      browser: true,
      config: { tools: { htmlPlugin: false }, plugins: [pluginReact()] },
      files: formsApp,
    })
    const browser = await openTestPage(server.url!)
    await expectFormsKeepState(server, browser)
    expect(reportedErrors(server)).toEqual([])
  })

  test('Solid: a Hydrate child with a ref and a reassigned capture shows an edit in place', async () => {
    const server = await startRsbuildStartDevServer({
      framework: 'solid',
      hmr: true,
      browser: true,
      config: {
        ...solidAppConfig.rsbuildConfig,
        tools: { htmlPlugin: false },
      },
      files: { ...solidApp, 'src/widgets.tsx': solidRefWidgets('v1') },
    })
    const browser = await openTestPage(server.url!)
    await browser.waitForText('hydrated', {
      selector: '[data-testid=hydrated]',
    })
    await expectSolidRefCaptureEdits(server, browser)
    expect(reportedErrors(server)).toEqual([])
  })
})
