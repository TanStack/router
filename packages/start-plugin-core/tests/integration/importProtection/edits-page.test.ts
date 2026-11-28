/**
 * The edits of edits.test.ts (SPEC J6.13, G10) seen by a
 * real browser page of a Start app on Vite's dev server: a component uses
 * the server-only `src/secret.server.ts` only in
 * `createIsomorphicFn().server()` (allowed), then also live (denied), then
 * only in `.server()` again; the target is deleted and recreated between
 * the steps (`describePageSteps`).
 */
import react from '@vitejs/plugin-react'
import {
  hmrSyncModule,
  settlePage,
  trackRequests,
} from '@tanstack/compiler-test-utils/hmr-sync'
import { reactOptimizeDeps } from '../hydrate-dev-edits'
import { openTestPage } from '../../test-page'
import { startDevServer } from '../../dev-server'
import { violationRecorder } from '../../importProtection/start-apps'
import {
  describePageSteps,
  importersIn,
  pageApp,
  pageSteps,
  pageWidget,
  readLiveSecret,
  recordedSince,
  secretServerModule,
} from './hosts'
import type { PageStepOutcome } from './hosts'

/** Runs every step once, shared by the tests. */
let outcomes: Promise<Array<PageStepOutcome>> | undefined
const run = () =>
  (outcomes ??= (async () => {
    const recorder = violationRecorder({ log: 'always' })
    const server = await startDevServer({
      start: { importProtection: recorder.importProtection },
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
      // The router module loads `src/hmr-sync.ts` (`settlePage`)
      files: {
        ...pageApp,
        'src/router.ts': `${pageApp['src/router.ts']}import './hmr-sync'\n`,
        'src/hmr-sync.ts': hmrSyncModule,
      },
    })
    const browser = await openTestPage(new URL('/', server.url).href)
    const inFlight = trackRequests(browser)
    const result: Array<PageStepOutcome> = []
    for (const { step, live } of pageSteps) {
      let since = 0
      if (step > 1) {
        await server.edit({ 'src/secret.server.ts': null })
        await server.edit({ 'src/secret.server.ts': secretServerModule })
        await server.idle()
        since = recorder.violations.length
        await server.edit({ 'src/widget.tsx': pageWidget(step, live) })
      }
      await browser.waitForText(`step-${step}`, {
        selector: '[data-testid=widget]',
      })
      await settlePage(server, browser, inFlight)
      const served = await server.load('/src/widget.tsx')
      await server.idle()
      result.push({
        text: await browser.text('[data-testid=widget]'),
        ...(live && { live: await readLiveSecret(browser) }),
        loads: browser.loads(),
        servedSecret: Object.values(served).some((code) =>
          code.includes('MARK_SECRET'),
        ),
        reported: importersIn(
          recordedSince({ root: server.root, ...recorder }, since),
          'client',
        ),
      })
    }
    return result
  })())

describePageSteps(run)
