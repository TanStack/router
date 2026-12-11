import fs from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import { measure, sidebarLink, variant, visible } from './helpers'
import type { NavSample } from './helpers'
import type { Page } from '@playwright/test'

// Timings are printed and written to `benchmark-results/`, never asserted.
// One build serves every variant: each replica opens a fresh browser context
// per variant (selected at runtime, like the HUD switcher) and reverses the
// variant order on every other replica, so machine drift affects all alike.
// CI only runs one smoke replica to keep the scenarios working.
const smoke = !!process.env.CI
const rates = smoke
  ? [1]
  : (process.env.BENCH_CPU_RATES ?? '1,4').split(',').map(Number)
const replicas = smoke ? 1 : Number(process.env.BENCH_ROUNDS ?? 10)
const variants = (
  process.env.BENCH_VARIANTS ?? 'cold,default,history,opt-in,custom-evict'
).split(',')
const resultsDir = path.join(import.meta.dirname, '../benchmark-results')

async function open(page: Page, to: string) {
  await page.goto(to)
  await page.waitForFunction(
    () => (window as any).__router?.state.status === 'idle',
  )
}

const go = (page: Page, label: string, to: string, search?: object) =>
  measure(page, label, () =>
    page.evaluate(
      ([t, s]) => (window as any).__router.navigate({ to: t, search: s }),
      [to, search] as const,
    ),
  )

type Scenario = (page: Page, variant: string) => Promise<NavSample>

/** Each scenario returns one sample of the navigation it benchmarks. */
const scenarios: Record<string, Scenario> = {
  'heavy 1500: first visit': async (page) => {
    await open(page, '/xyz')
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
  'dashboard: all costs, hover 500 ms + click, first visit': async (page) => {
    await open(page, '/xyz')
    // The link prerenders on hover, so the Suspense query starts early.
    const link = sidebarLink(page, 'Dashboard')
    await link.hover()
    await page.waitForTimeout(500)
    return measure(page, 'click', () => link.click())
  },
  'heavy 1500: hover + 100 ms press, first visit': async (page) => {
    await open(page, '/xyz')
    // `defaultPreload: { data: 'intent', prerender: 'pointerdown' }` loads
    // data on hover and prerenders between press and release (timing starts
    // at the click, which fires on release).
    await sidebarLink(page, 'Heavy 1500').hover()
    await page.waitForTimeout(300)
    return measure(page, 'press', async () => {
      await page.mouse.down()
      await page.waitForTimeout(100)
      await page.mouse.up()
    })
  },
  'route prerender: true, preloadRoute() + click, first visit': async (
    page,
    v,
  ) => {
    await open(page, '/preload')
    // A call without `prerender` lets the route's `prerender: true` decide.
    await page
      .getByRole('button', { name: 'Preload route prerender: true' })
      .click()
    if (v !== 'cold') {
      // Hidden prerendered DOM, so the click below reveals it.
      await expect(page.getByTestId('heavy-prerender')).toBeAttached()
    }
    await page.waitForTimeout(400)
    const link = page.getByRole('link', { name: 'Route prerender: true' })
    return measure(page, 'click', () => link.click())
  },
}

/** Dashboard routes report click→ready (content and Suspense data painted). */
const headline = (s: NavSample) => s.readyMs ?? s.paintMs

function median(values: Array<number>) {
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/**
 * Distribution-free 95% confidence interval for the median, from the order
 * statistics of the sign test: `[s[k], s[n - 1 - k]]` for the largest `k`
 * with P(Binomial(n, 1/2) <= k) <= 2.5%. Needs at least 6 values.
 */
function medianCI(values: Array<number>) {
  const s = [...values].sort((a, b) => a - b)
  const n = s.length
  let k = -1
  for (let i = 0, cdf = 0, p = 0.5 ** n; (cdf += p) <= 0.025; i++) {
    k = i
    p *= (n - i) / (i + 1)
  }
  return k < 0 ? undefined : ([s[k], s[n - 1 - k]] as const)
}

const fmt = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n).toString())
const mountsPerNav = (samples: Array<NavSample>) =>
  fmt(samples.reduce((sum, s) => sum + s.mounts, 0) / samples.length)

type Samples = Record<string, Record<string, Array<NavSample>>>

function report(rate: number, results: Samples) {
  const header = `| Scenario | ${variants.join(' | ')} |\n|---|${variants.map(() => '---:').join('|')}|`
  const summary: Array<string> = []
  const detail: Array<string> = []
  for (const [scenario, byVariant] of Object.entries(results)) {
    const base = variants.includes('cold') && byVariant.cold
    const cells = variants.map((v) => {
      const samples = byVariant[v]
      const ms = `${fmt(median(samples.map(headline)))} ms`
      if (!base || v === 'cold') {
        return `${ms}; ${mountsPerNav(samples)} mounts`
      }
      // Paired per replica: both samples ran back to back.
      const speedups = samples.map((s, i) => headline(base[i]) / headline(s))
      const ci = medianCI(speedups)
      const verdict = !ci
        ? ''
        : ci[0] > 1
          ? ' **faster**'
          : ci[1] < 1
            ? ' **slower**'
            : ' same'
      const range = ci ? ` [${ci[0].toFixed(2)}–${ci[1].toFixed(2)}]` : ''
      return `${ms}, ${median(speedups).toFixed(2)}×${range}${verdict}; ${mountsPerNav(samples)} mounts`
    })
    const metric =
      byVariant[variants[0]][0].readyMs === undefined ? '' : ' (ready)'
    summary.push(`| ${scenario}${metric} | ${cells.join(' | ')} |`)
    detail.push(
      `| ${scenario} | ${variants
        .map((v) => {
          const samples = byVariant[v]
          return `${fmt(median(samples.map((s) => s.paintMs)))} / ${fmt(median(samples.map((s) => s.commitMs)))}`
        })
        .join(' | ')} |`,
    )
  }
  return [
    `### ${rate}x CPU throttling, ${replicas} interleaved replicas`,
    '',
    'Median click→ready for routes marked (ready), otherwise click→paint. Each variant shows its speedup over `cold` (median of per-replica ratios) with a 95% confidence interval; **faster**/**slower** when the interval excludes 1 (not corrected for multiple comparisons). Mounts per navigation: 0 means a hidden view was shown again.',
    '',
    header,
    ...summary,
    '',
    'Median click→first paint / click→commit in ms. For (ready) routes, `cold` first paints a loading fallback, so compare those rows by click→ready above.',
    '',
    header,
    ...detail,
  ].join('\n')
}

test.describe.configure({ mode: 'serial' })

for (const rate of rates) {
  test(`benchmark every variant at ${rate}x CPU throttling`, async ({
    browser,
    baseURL,
  }) => {
    test.skip(variant !== 'default', 'Runs every variant from one build')
    test.setTimeout(0)
    const results: Samples = {}
    for (let replica = 0; replica < replicas; replica++) {
      const order = replica % 2 ? [...variants].reverse() : variants
      for (const v of order) {
        const context = await browser.newContext({ baseURL })
        await context.addInitScript((value) => {
          localStorage.setItem('tanstack-router-view-cache-variant', value)
        }, v)
        const page = await context.newPage()
        const cdp = await context.newCDPSession(page)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate })
        await open(page, '/xyz')
        await expect(page.getByTestId('variant')).toHaveText(v)
        for (const [name, run] of Object.entries(scenarios)) {
          // The unmeasured run populates caches for revisits.
          if (!name.includes('first visit')) {
            await run(page, v)
          }
          ;((results[name] ??= {})[v] ??= [])[replica] = await run(page, v)
        }
        await context.close()
      }
    }
    if (smoke) {
      console.info(
        '[TanStack Router view cache] benchmark smoke run: no results',
      )
      return
    }
    const markdown = report(rate, results)
    console.info(`\n${markdown}\n`)
    fs.mkdirSync(resultsDir, { recursive: true })
    fs.writeFileSync(
      path.join(resultsDir, `${rate}x.json`),
      JSON.stringify(results, null, 2),
    )
    fs.writeFileSync(path.join(resultsDir, `${rate}x.md`), markdown)
  })
}

test('HUD A/B loop reports a median', async ({ page }) => {
  test.setTimeout(120_000)
  await open(page, '/xyz')
  await page.getByRole('button', { name: 'Run A/B nav loop' }).click()
  await expect(page.getByTestId('loop-result')).toContainText(
    `ms (${variant})`,
    { timeout: 100_000 },
  )
  await expect(visible(page, 'xyz')).toBeVisible()
  console.info(await page.getByTestId('loop-result').textContent())
})
