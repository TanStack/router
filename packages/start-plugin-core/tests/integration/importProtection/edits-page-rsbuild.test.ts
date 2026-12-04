// The page edits of edits-page.test.ts on Rsbuild's dev server (SPEC J6.13, G10).
import { pluginReact } from '@rsbuild/plugin-react'
import { openTestPage } from '../../test-page'
import { startRsbuildStartDevServer } from '../../rsbuild-dev-server'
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
  settledAcrossTurn,
} from './hosts'
import type { PageStepOutcome } from './hosts'

const compileTimeout = 60_000

let outcomes: Promise<Array<PageStepOutcome>> | undefined
const run = () =>
  (outcomes ??= (async () => {
    const recorder = violationRecorder({ log: 'always' })
    const server = await startRsbuildStartDevServer({
      compileTimeout,
      hmr: true,
      browser: true,
      config: { tools: { htmlPlugin: false }, plugins: [pluginReact()] },
      // `log: 'always'`: a stale violation shows in the compile of the step that removed it.
      start: { importProtection: recorder.importProtection },
      files: pageApp,
    })
    const browser = await openTestPage(server.url!)
    const result: Array<PageStepOutcome> = []
    for (const { step, live } of pageSteps) {
      let since = 0
      if (step > 1) {
        // Each edit settled: a removal landing while Rspack compiles is lost (KNOWN-BUGS.md).
        await settledAcrossTurn(server)
        await server.edit({ 'src/secret.server.ts': null })
        await settledAcrossTurn(server)
        await server.edit({ 'src/secret.server.ts': secretServerModule })
        await settledAcrossTurn(server)
        since = recorder.violations.length
        await server.edit({ 'src/widget.tsx': pageWidget(step, live) })
      }
      await browser.waitForText(`step-${step}`, {
        selector: '[data-testid=widget]',
      })
      await settledAcrossTurn(server)
      const client = [
        ...Object.values(await server.outputs('client')),
        ...Object.values(await server.hotUpdates('client')),
      ]
      result.push({
        text: await browser.text('[data-testid=widget]'),
        ...(live && { live: await readLiveSecret(browser) }),
        loads: browser.loads(),
        servedSecret: client.some((code) => code.includes('MARK_SECRET')),
        reported: importersIn(
          recordedSince({ root: server.root, ...recorder }, since),
          'client',
        ),
      })
    }
    return result
  })())

describePageSteps(run)
