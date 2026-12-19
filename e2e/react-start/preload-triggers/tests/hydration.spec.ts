import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'

declare global {
  interface Window {
    idleCallbacks: Map<number, IdleRequestCallback>
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let id = 0
    window.idleCallbacks = new Map()
    window.requestIdleCallback = (callback) => {
      window.idleCallbacks.set(++id, callback)
      return id
    }
    window.cancelIdleCallback = (handle) => {
      window.idleCallbacks.delete(handle)
    }
  })

  const response = await page.goto('/')
  const html = await response!.text()
  expect(html).toContain('data-ts-hydrate-interaction-events="click"')
  expect(html).toContain('data-testid="split-counter"')
  await expect(page.getByTestId('route-hydrated')).toBeAttached()
  await page.waitForFunction(() => window.idleCallbacks.size > 0)
  await expect(page.getByTestId('counter-hydrated')).not.toBeAttached()
})

test('idle prefetch survives a rerender and the first click hydrates and replays', async ({
  page,
}) => {
  const pendingIdle = () =>
    page.evaluate(() => [...window.idleCallbacks.keys()])
  const before = await pendingIdle()
  const rerender = page.getByTestId('route-hydrated')
  await rerender.click()
  await expect(rerender).toHaveText('Rerender 1')
  expect(await pendingIdle()).toEqual(before)

  const chunk = page.waitForResponse(async (response) => {
    return (
      response.request().resourceType() === 'script' &&
      (await response.text()).includes('split-counter')
    )
  })
  await page.evaluate(() => {
    for (const [id, callback] of window.idleCallbacks) {
      window.idleCallbacks.delete(id)
      callback({ didTimeout: false, timeRemaining: () => 50 })
    }
  })
  await chunk
  await expect(page.getByTestId('counter-hydrated')).not.toBeAttached()

  const counter = page.getByTestId('split-counter')
  await counter.click()
  await expect(page.getByTestId('counter-hydrated')).toBeAttached()
  await expect(counter).toHaveText('1')
  // Start dispatches a new MouseEvent for replay, unlike a direct browser click.
  await expect(counter).toHaveAttribute('data-trusted', 'false')
})

test('a matching media query hydrates without waiting for idle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 500, height: 720 })
  await expect(page.getByTestId('counter-hydrated')).toBeAttached()
  const counter = page.getByTestId('split-counter')
  await counter.click()
  await expect(counter).toHaveText('1')
  await expect(counter).toHaveAttribute('data-trusted', 'true')
})
