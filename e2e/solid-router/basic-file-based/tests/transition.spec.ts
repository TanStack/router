import { expect } from '@playwright/test'
import { apiTest as test } from '@tanstack/router-e2e-utils'

test('transitions/count/create-resource should keep old values visible during navigation', async ({
  page,
}) => {
  await page.goto('/transition/count/create-resource')

  await expect(page.getByTestId('n-value')).toContainText('n: 1')
  await expect(page.getByTestId('double-value')).toContainText('double: 2')

  const bodyTexts: Array<string> = []

  const pollInterval = setInterval(async () => {
    const text = await page
      .locator('body')
      .textContent()
      .catch(() => '')
    if (text) bodyTexts.push(text)
  }, 50)

  await page.getByTestId('increase-button').click()

  await expect(page.getByTestId('n-value')).toContainText('n: 1', {
    timeout: 2_000,
  })
  await expect(page.getByTestId('double-value')).toContainText('double: 2', {
    timeout: 2_000,
  })

  await expect(page.getByTestId('n-value')).toContainText('n: 2', {
    timeout: 5_000,
  })
  await expect(page.getByTestId('double-value')).toContainText('double: 4', {
    timeout: 5_000,
  })

  clearInterval(pollInterval)

  // With proper transitions, old values should remain visible until new ones arrive
  const hasLoadingText = bodyTexts.some((text) => text.includes('Loading...'))

  if (hasLoadingText) {
    throw new Error(
      'FAILED: "Loading..." appeared during navigation. ' +
        'Solid Router should use transitions to keep old values visible.',
    )
  }
})

for (const returnMethod of ['Link', 'browser history Back'] as const) {
  test(`returning to A while B suspends keeps A visible via ${returnMethod}`, async ({
    page,
  }) => {
    await page.goto('/pending-back/a')
    await expect(page.getByTestId('pending-back-a')).toBeVisible()

    await page.evaluate(() => {
      const data = Promise.withResolvers<string>()
      const started = Promise.withResolvers<void>()
      window.pendingBackControl = {
        data: data.promise,
        resolve: data.resolve,
        started: started.promise,
        markStarted: started.resolve,
      }
    })

    await page.getByTestId('pending-back-b-link').click()
    await page.evaluate(async () => {
      if (!window.pendingBackControl) {
        throw new Error('The pending Back fixture was not initialized')
      }
      await window.pendingBackControl.started
    })
    await expect(page).toHaveURL('/pending-back/b')
    await expect(page.getByTestId('pending-back-a')).toBeVisible()

    if (returnMethod === 'Link') {
      await page.getByTestId('pending-back-a-link').click()
    } else {
      await page.goBack()
    }

    await expect(page).toHaveURL('/pending-back/a')
    await expect(page.getByTestId('pending-back-a')).toBeVisible()
    await expect(page.getByTestId('pending-back-b')).not.toBeVisible()

    await page.evaluate(() => {
      const control = window.pendingBackControl
      if (!control) {
        throw new Error('The pending Back fixture was not initialized')
      }
      control.resolve('B')
    })
    // Let the superseded B resolution flush so a late stale render cannot
    // slip past the assertions below.
    await page.waitForTimeout(100)
    await expect(page).toHaveURL('/pending-back/a')
    await expect(page.getByTestId('pending-back-a')).toBeVisible()
    await expect(page.getByTestId('pending-back-b')).not.toBeVisible()
  })
}
