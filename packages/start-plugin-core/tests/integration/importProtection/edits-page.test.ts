// Edits seen by a real page on Vite's dev server (SPEC J6.13, G10): a component uses the denied
// file only in `.server()`, then also live, then only in `.server()`; the file is recreated between.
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

let outcomes: Promise<Array<PageStepOutcome>> | undefined
const run = () =>
  (outcomes ??= (async () => {
    const recorder = violationRecorder({ log: 'always' })
    const server = await startDevServer({
      start: { importProtection: recorder.importProtection },
      browser: true,
      config: { optimizeDeps: reactOptimizeDeps },
      plugins: [react()],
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
