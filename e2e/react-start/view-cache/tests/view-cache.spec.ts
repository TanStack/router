import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Page } from '@playwright/test'

const variant = process.env.VITE_VIEW_CACHE_VARIANT ?? 'default'
const viewCache = variant !== 'cold'

type Telemetry = {
  mounts: Record<string, number>
  navs: Array<{ from: string; to: string; jsMs: number; paintMs: number }>
}

const telemetry = (page: Page) =>
  page.evaluate(() => (window as any).__telemetry as Telemetry)

const mounts = async (page: Page, name: string) =>
  (await telemetry(page)).mounts[name] ?? 0

/** `getByTestId` also matches hidden `<Activity>` DOM. */
const visible = (page: Page, testId: string) =>
  page.locator(`[data-testid="${testId}"]:visible`)

const nav = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })

async function gotoHydrated(page: Page, path: string) {
  await page.goto(path)
  // `<ClientOnly>` content renders only after hydration.
  await expect(page.getByTestId('router-isLoading')).toHaveText('false')
  await expect(page.getByTestId('router-status')).toHaveText('idle')
  await expect(page.getByTestId('variant')).toHaveText(variant)
}

test.afterAll(() => {
  console.info(`TanStack Start View Caching (${variant}) done`)
})

test('SSR HTML contains only the requested view and hydrates cleanly', async ({
  page,
  request,
}) => {
  const html = await (await request.get('/a')).text()
  expect(html.match(/data-testid="a-view"/g)).toHaveLength(1)
  expect(html).not.toContain('data-testid="b-view"')
  // Hidden `<Activity>` boundaries must never be streamed by the server.
  expect(html).not.toContain('display:none')

  await gotoHydrated(page, '/a')
  await expect(visible(page, 'a-view')).toHaveAttribute(
    'data-loaded-on',
    'server',
  )
  expect(await mounts(page, 'a')).toBe(1)
})

// React #418: a different server and client tree shape below the outlet
// shifts every `useId()` and fails hydration.
test.describe('useId() values survive hydration', () => {
  // The not-found document responds with status 404.
  test.use({ whitelistErrors: [/status of 404/] })

  for (const [path, names] of [
    ['/ids', ['layout', 'page']],
    ['/ids/missing', ['layout', 'not-found']],
  ] as const) {
    test(path, async ({ page, request }) => {
      const html = await (await request.get(path)).text()
      const errors: Array<string> = []
      page.on('console', (message) => {
        if (message.type() === 'error') {
          errors.push(message.text())
        }
      })
      page.on('pageerror', (error) => errors.push(error.message))
      await gotoHydrated(page, path)
      expect(
        errors.filter((error) =>
          /hydrat|did not match|server rendered|Minified React error #(418|423|425)\b/i.test(
            error,
          ),
        ),
      ).toEqual([])
      for (const name of names) {
        const id = html.match(
          new RegExp(`data-testid="id-${name}">([^<]+)<`),
        )?.[1]
        expect(id).toBeTruthy()
        await expect(visible(page, `id-${name}`)).toHaveText(id!)
      }
    })
  }
})

test('the SSR-rendered route is kept alive after hydration', async ({
  page,
}) => {
  await gotoHydrated(page, '/a')
  await page.getByLabel('Page a input').fill('typed on a')
  await visible(page, 'a-counter').click()
  await expect(visible(page, 'a-counter')).toHaveText('count: 1')

  await nav(page, 'Page B').click()
  await expect(visible(page, 'b-view')).toBeVisible()
  await expect(visible(page, 'a-view')).toHaveCount(0)
  await nav(page, 'Page A').click()
  await expect(visible(page, 'a-view')).toBeVisible()

  const input = page.locator('input[aria-label="Page a input"]:visible')
  if (viewCache) {
    await expect(input).toHaveValue('typed on a')
    await expect(visible(page, 'a-counter')).toHaveText('count: 1')
    expect(await mounts(page, 'a')).toBe(1)
  } else {
    await expect(input).toHaveValue('')
    await expect(visible(page, 'a-counter')).toHaveText('count: 0')
    expect(await mounts(page, 'a')).toBe(2)
  }
  console.table(
    (await telemetry(page)).navs.map(({ from, to, jsMs, paintMs }) => ({
      variant,
      from,
      to,
      jsMs: jsMs.toFixed(1),
      paintMs: paintMs.toFixed(1),
    })),
  )
})

test('render-triggered prerender starts only after hydration', async ({
  page,
}) => {
  await gotoHydrated(page, '/prerender-source')
  if (viewCache) {
    await expect.poll(() => mounts(page, 'prerender-target')).toBe(1)
  }
  await expect(visible(page, 'prerender-target')).toHaveCount(0)

  await page.getByRole('link', { name: 'Render-preloaded target' }).click()
  await expect(visible(page, 'prerender-target')).toBeVisible()
  expect(await mounts(page, 'prerender-target')).toBe(1)
})

test('deferred data streamed by the server survives a hide and reveal', async ({
  page,
}) => {
  await gotoHydrated(page, '/deferred')
  await expect(visible(page, 'deferred-value')).toHaveText('deferred value #1')

  await nav(page, 'Page A').click()
  await expect(visible(page, 'a-view')).toBeVisible()
  await nav(page, 'Deferred').click()
  await expect(visible(page, 'deferred-view')).toBeVisible()
  // The loader reruns on reveal; the value is either the previous or the
  // fresh one, never a value from another view.
  await expect(visible(page, 'deferred-value')).toHaveText(
    /deferred value #\d+/,
  )
  expect(await mounts(page, 'deferred')).toBe(viewCache ? 1 : 2)
})

test('logout with clearCache() drops every hidden view of the previous user', async ({
  page,
}) => {
  await gotoHydrated(page, '/account')
  await expect(visible(page, 'login')).toBeVisible()

  await page.getByRole('button', { name: 'Log in as alice' }).click()
  await expect(visible(page, 'account-secret')).toHaveText('secret of alice')
  await page.getByLabel('Account note').fill('alice private note')

  await page.getByRole('button', { name: 'Log out (clearCache)' }).click()
  await expect(visible(page, 'login')).toBeVisible()
  await expect(page.getByTestId('account-view')).toHaveCount(0)
  expect(await page.content()).not.toContain('secret of alice')

  await page.getByRole('button', { name: 'Log in as bob' }).click()
  await expect(visible(page, 'account-secret')).toHaveText('secret of bob')
  await expect(page.getByLabel('Account note')).toHaveValue('')
  await expect(page.locator('[data-user="alice"]')).toHaveCount(0)
})
