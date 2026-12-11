import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export const variant = process.env.VITE_VIEW_CACHE_VARIANT ?? 'default'
/** `<Activity>` route caching is enabled at all. */
export const viewCache = variant !== 'cold'
/** Routes without a `viewCache` option are kept alive. */
export const cachesByDefault = viewCache && variant !== 'opt-in'
/** Push navigations reveal kept-alive views (vs. Back/Forward only). */
export const restoresOnPush = viewCache && variant !== 'history'
/** `viewCachePrerender()` prerenders routes without an explicit opt-in. */
export const prerendersByDefault = cachesByDefault

export interface NavSample {
  from: string
  to: string
  commitMs: number
  eventMs?: number
  paintMs: number
  /** Only for routes with `staticData.measureReady` (the dashboard). */
  readyMs?: number
  mounts: number
  effects: number
  domNodes: number
}

type Telemetry = {
  mounts: Record<string, number>
  effects: Record<string, number>
  counts: Record<string, number>
  effectLog: Array<string>
  navs: Array<NavSample>
  inFlight: number
}

export const getTelemetry = (page: Page) =>
  page.evaluate(() => (window as any).__telemetry as Telemetry)

export async function mounts(page: Page, name: string) {
  return (await getTelemetry(page)).mounts[name] ?? 0
}

export async function counts(page: Page, name: string) {
  return (await getTelemetry(page)).counts[name] ?? 0
}

/** Printed (never asserted) navigation timings, collected per test file. */
export const timings: Array<NavSample & { scenario: string }> = []

export function printTimings(title: string) {
  if (!timings.length) {
    return
  }
  console.info(`\n[TanStack Router view cache] ${title} (variant: ${variant})`)
  console.table(
    timings.map((t) => ({
      scenario: t.scenario,
      navigation: `${t.from} → ${t.to}`,
      'click→paint ms': Number(t.paintMs.toFixed(1)),
      'click→commit ms': Number(t.commitMs.toFixed(1)),
      'click→ready ms':
        t.readyMs === undefined ? '—' : Number(t.readyMs.toFixed(1)),
      'event ms': t.eventMs ?? '≤16',
      mounts: t.mounts,
      effects: t.effects,
      DOM: t.domNodes,
    })),
  )
  timings.length = 0
}

/** Runs `action` and waits until the triggered navigation has painted. */
export async function measure(
  page: Page,
  scenario: string,
  action: () => Promise<unknown>,
) {
  // A previous navigation's sample can still be waiting for its paint.
  await page.waitForFunction(() => (window as any).__telemetry.inFlight === 0)
  const before = (await getTelemetry(page)).navs.length
  await action()
  await page.waitForFunction((n) => {
    const t = (window as any).__telemetry
    return t.navs.length > n && t.inFlight === 0
  }, before)
  const sample = (await getTelemetry(page)).navs.at(-1)!
  timings.push({ ...sample, scenario })
  return sample
}

export const sidebarLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', {
    name,
    exact: true,
  })

export const nav = (page: Page, name: string, scenario = name) =>
  measure(page, scenario, () => sidebarLink(page, name).click())

export const back = (page: Page, scenario = 'back') =>
  measure(page, scenario, () => page.goBack())

export async function gotoApp(page: Page, path = '/') {
  await page.goto(path)
  await page.waitForFunction(
    () => (window as any).__router?.state.status === 'idle',
  )
  await expect(page.getByTestId('variant')).toHaveText(variant)
}

/** Only the visible element; `getByTestId` also matches hidden `<Activity>` DOM. */
export const visible = (page: Page, testId: string) =>
  page.locator(`[data-testid="${testId}"]:visible`)

/**
 * Records the `data-*` attributes of every visible element matching `selector`
 * on each animation frame, to catch stale data that is painted only briefly.
 */
export async function recordFrames(page: Page, selector: string) {
  await page.evaluate((sel) => {
    const frames: Array<Array<Record<string, string>>> = []
    const w = window as any
    w.__frames = frames
    w.__recording = true
    const tick = () => {
      frames.push(
        Array.from(document.querySelectorAll<HTMLElement>(sel))
          .filter((el) => el.checkVisibility())
          .map((el) => ({ ...el.dataset }) as Record<string, string>),
      )
      if (w.__recording) {
        requestAnimationFrame(tick)
      }
    }
    requestAnimationFrame(tick)
  }, selector)
  return async () => {
    // Let at least two more frames paint before stopping.
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    )
    return page.evaluate(() => {
      const w = window as any
      w.__recording = false
      return w.__frames as Array<Array<Record<string, string>>>
    })
  }
}

/** Stores a DOM node under `key` so its identity can be compared later. */
export async function pinNode(page: Page, key: string, selector: string) {
  await page.evaluate(
    ([k, sel]) => {
      ;(window as any)[`__pin_${k}`] = document.querySelector(sel)
    },
    [key, selector] as const,
  )
}

export async function isSameNode(page: Page, key: string, selector: string) {
  return page.evaluate(
    ([k, sel]) => {
      const pinned = (window as any)[`__pin_${k}`]
      return (
        pinned != null &&
        pinned.isConnected &&
        Array.from(document.querySelectorAll(sel)).some(
          (el) => el === pinned && (el as HTMLElement).checkVisibility(),
        )
      )
    },
    [key, selector] as const,
  )
}
