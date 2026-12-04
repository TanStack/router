import { chromium } from '@playwright/test'
import { browserOf, prepare, selectScenarios } from './prepare.ts'
import { UsageError, log, onCleanup } from './util.ts'

interface ManualValues {
  baseline?: string
  candidate?: string
  scenario?: string
  cpu?: string
  browser?: string
  'no-build'?: boolean
}

function pickScenario(values: ManualValues) {
  const scenarios = selectScenarios(values.scenario ?? 'split-matrix')
  if (scenarios.length !== 1) {
    throw new UsageError('manual and serve take exactly one --scenario')
  }
  return scenarios[0]!
}

function untilInterrupted() {
  return new Promise<number>(() => {
    // Resolved by SIGINT/SIGTERM handling in cli.ts, which exits the process.
  })
}

/** Builds and serves both variants; prints the URLs for any browser. */
export async function serve(values: ManualValues) {
  const scenario = pickScenario(values)
  const { targets } = await prepare(values, [scenario])
  const { baseline, candidate } = targets[scenario.name]!
  log(`
Serving ${scenario.name} (Ctrl+C to stop):
  baseline:  ${baseline.url}?overlay
  candidate: ${candidate.url}?overlay
The overlay shows per-navigation timings; DevTools' Performance panel shows tsr:* measures.`)
  return untilInterrupted()
}

/**
 * Opens both variants in headed Chrome with DevTools, the metrics overlay,
 * and User Timing measures, for exploring and debugging by hand.
 */
export async function manual(values: ManualValues) {
  const scenario = pickScenario(values)
  const channel = browserOf(values.browser, 'chrome')
  const cpu = Number(values.cpu ?? 1)
  if (!Number.isInteger(cpu) || cpu < 1) {
    throw new UsageError('manual takes one integer --cpu rate ≥ 1')
  }
  const { targets } = await prepare(values, [scenario])
  const browser = await chromium.launch({
    channel,
    headless: false,
    args: ['--auto-open-devtools-for-tabs'],
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  })
  onCleanup(() => browser.close())
  const context = await browser.newContext({ viewport: null })
  await context.addInitScript(() => {
    window.__TSR_BENCH_OVERLAY__ = true
  })
  for (const label of ['baseline', 'candidate'] as const) {
    const page = await context.newPage()
    await page.goto(targets[scenario.name]![label].url)
    if (cpu > 1) {
      const cdp = await context.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    }
  }
  log(`
Opened ${scenario.name} in two tabs (baseline, candidate) with DevTools.
- Click the links; the overlay shows paint, commit, loader start and frame flags per navigation.
- Record in the DevTools Performance panel: tsr:click→* measures appear in the Timings track.
- Network conditions: pick "Fast 4G" or "Slow 4G" in the DevTools Network panel (same as --net).
- Opening a variant URL in a new tab gives the HTTP-cached state.${cpu > 1 ? `\n- CPU is throttled ${cpu}x via CDP.` : ''}
Close the browser or press Ctrl+C to stop.`)
  await new Promise<void>((resolve) =>
    browser.once('disconnected', () => resolve()),
  )
  return 0
}
