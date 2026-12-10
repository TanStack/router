import fs from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import { gotoApp, measure, sidebarLink, variant, visible } from './helpers'
import type { NavSample } from './helpers'
import type { Page } from '@playwright/test'

// Timings are printed and written to `benchmark-results/`, never asserted:
// CI machines cannot produce reproducible numbers.
const rates = (process.env.BENCH_CPU_RATES ?? '1,4').split(',').map(Number)
const rounds = Number(process.env.BENCH_ROUNDS ?? (process.env.CI ? 2 : 7))
const resultsDir = path.join(import.meta.dirname, '../benchmark-results')

type Stats = {
  rounds: number
  medianPaintMs: number
  p75PaintMs: number
  minPaintMs: number
  medianCommitMs: number
  /** Click until the content (including Suspense data) painted. */
  medianReadyMs?: number
  mountsPerNav: number
}

const quantile = (values: Array<number>, q: number) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]!
}
const round1 = (n: number) => Math.round(n * 10) / 10

function stats(samples: Array<NavSample>): Stats {
  const paint = samples.map((s) => s.paintMs)
  const ready = samples.flatMap((s) =>
    s.readyMs === undefined ? [] : [s.readyMs],
  )
  return {
    rounds: samples.length,
    medianPaintMs: round1(quantile(paint, 0.5)),
    p75PaintMs: round1(quantile(paint, 0.75)),
    minPaintMs: round1(Math.min(...paint)),
    medianCommitMs: round1(
      quantile(
        samples.map((s) => s.commitMs),
        0.5,
      ),
    ),
    medianReadyMs: ready.length ? round1(quantile(ready, 0.5)) : undefined,
    mountsPerNav: round1(
      samples.reduce((sum, s) => sum + s.mounts, 0) / samples.length,
    ),
  }
}

const go = (page: Page, label: string, to: string, search?: object) =>
  measure(page, label, () =>
    page.evaluate(
      ([t, s]) => (window as any).__router.navigate({ to: t, search: s }),
      [to, search] as const,
    ),
  )

/** Each scenario returns one sample of the navigation it benchmarks. */
const scenarios: Record<string, (page: Page) => Promise<NavSample>> = {
  'heavy 1500: first visit': async (page) => {
    await gotoApp(page, '/xyz')
    return go(page, 'first visit', '/heavy', { nodes: 1500 })
  },
  'heavy 1500: revisit (push)': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'revisit', '/heavy', { nodes: 1500 })
  },
  'heavy 5000: revisit (push)': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'revisit', '/heavy', { nodes: 5000 })
  },
  'heavy 5000: Back': async (page) => {
    await go(page, 'leave', '/xyz')
    return measure(page, 'back', () => page.goBack())
  },
  'layout /xyz → /foo/bar': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'enter layout', '/foo/bar')
  },
  'params /users/1 ↔ /users/2': async (page) => {
    // The URL carries the default `?q=` search, so compare the pathname only.
    const to = new URL(page.url()).pathname.endsWith('/users/1') ? '2' : '1'
    return measure(page, `user ${to}`, () =>
      page.evaluate(
        (id) =>
          (window as any).__router.navigate({
            to: '/users/$userId',
            params: { userId: id },
          }),
        to,
      ),
    )
  },
  // The dashboard isolates React work: each preset keeps the DOM small.
  'dashboard: 3000 components, revisit (push)': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'revisit', '/expensive', { rows: 0, fetchMs: 0 })
  },
  'dashboard: 50k rows in render, revisit (push)': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'revisit', '/expensive', { components: 0, fetchMs: 0 })
  },
  'dashboard: 300 ms suspense query, revisit (push)': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'revisit', '/expensive', { components: 0, rows: 0 })
  },
  'dashboard: all costs, revisit (push)': async (page) => {
    await go(page, 'leave', '/xyz')
    return go(page, 'revisit', '/expensive', {})
  },
  'dashboard: all costs, Back': async (page) => {
    await go(page, 'leave', '/xyz')
    return measure(page, 'back', () => page.goBack())
  },
  'dashboard: all costs, hover + click first visit': async (page) => {
    await gotoApp(page, '/xyz')
    const link = sidebarLink(page, 'Dashboard')
    await link.hover()
    // A realistic hover dwell; prerendering variants render and fetch now.
    await page.waitForTimeout(500)
    return measure(page, 'click', () => link.click())
  },
  'hover + click prerender route (1500 nodes)': async (page) => {
    await gotoApp(page, '/preload')
    const link = page.getByRole('link', { name: 'Route prerender: true' })
    await link.hover()
    // Give data preload (and prerendering, where enabled) time to settle.
    await page.waitForTimeout(400)
    return measure(page, 'click', () => link.click())
  },
}

test.describe.configure({ mode: 'serial' })

for (const rate of rates) {
  test(`benchmark at ${rate}x CPU throttling`, async ({ page }) => {
    test.setTimeout(600_000)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })

    const results: Record<string, Stats> = {}
    await gotoApp(page, '/xyz')
    for (const [name, run] of Object.entries(scenarios)) {
      // One warm-up round populates caches (and keeps first visits honest).
      const warmup = name.includes('first visit') ? 0 : 1
      const samples: Array<NavSample> = []
      for (let i = 0; i < rounds + warmup; i++) {
        const sample = await run(page)
        if (i >= warmup) {
          samples.push(sample)
        }
      }
      results[name] = stats(samples)
    }
    console.info(
      `\n[TanStack Router Activity] benchmark: variant ${variant}, ${rate}x CPU throttling, ${rounds} rounds`,
    )
    console.table(results)

    fs.mkdirSync(resultsDir, { recursive: true })
    const file = path.join(resultsDir, `${variant}.json`)
    const existing = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, 'utf8'))
      : {}
    existing[rate] = results
    fs.writeFileSync(file, JSON.stringify(existing, null, 2))
  })
}

test('HUD A/B loop reports a median', async ({ page }) => {
  test.setTimeout(120_000)
  await gotoApp(page, '/xyz')
  await page.getByRole('button', { name: 'Run A/B nav loop' }).click()
  await expect(page.getByTestId('loop-result')).toContainText(
    `ms (${variant})`,
    { timeout: 100_000 },
  )
  await expect(visible(page, 'xyz')).toBeVisible()
  console.info(await page.getByTestId('loop-result').textContent())
})
