import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Locator, Page } from '@playwright/test'

async function openPage(page: Page) {
  await page.goto('/interaction')
  await expect(page.getByTestId('interaction-hydrated')).toBeAttached()
}

/** Holds back all scripts and data until the returned function is called. */
async function holdChunks(page: Page) {
  let release!: () => void
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/*', async (route) => {
    // WebKit ignores the mouse until the styles are there
    const type = route.request().resourceType()
    if (type !== 'document' && type !== 'stylesheet') {
      await released
    }
    await route.continue()
  })
  return release
}

// These tests don't use `locator.click()`: it clicks again when hydration
// replaces the element, so it hides a lost click.
async function getCenter(target: Locator) {
  const box = await target.boundingBox()
  expect(box).not.toBeNull()
  return [box!.x + box!.width / 2, box!.y + box!.height / 2] as const
}

for (const id of ['default', 'click-only', 'function', 'nested']) {
  test(`first click on the ${id} boundary runs the handler of the clicked button`, async ({
    page,
  }) => {
    await openPage(page)
    const releaseChunks = await holdChunks(page)
    const boundary = page.getByTestId(id)
    const cancel = boundary.getByRole('button', { name: 'Cancel' })

    await page.mouse.move(...(await getCenter(cancel)))
    await page.mouse.down()
    await page.mouse.up()
    releaseChunks()

    await expect(boundary.getByRole('status')).toHaveText('cancel')
    await expect(page.getByTestId('page-clicks')).toHaveText('1')
  })
}

test('a boundary that becomes ready during a press gets the click', async ({
  page,
}) => {
  await openPage(page)
  const releaseChunks = await holdChunks(page)
  const boundary = page.getByTestId('default')
  const cancel = boundary.getByRole('button', { name: 'Cancel' })

  await page.mouse.move(...(await getCenter(cancel)))
  await page.mouse.down()
  releaseChunks()
  await page.waitForTimeout(150)
  await page.mouse.up()

  await expect(boundary.getByRole('status')).toHaveText('cancel')
  await expect(page.getByTestId('page-clicks')).toHaveText('1')
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test('first tap runs the handler of the tapped button', async ({ page }) => {
    await openPage(page)
    const releaseChunks = await holdChunks(page)
    const boundary = page.getByTestId('default')
    const cancel = boundary.getByRole('button', { name: 'Cancel' })

    await page.touchscreen.tap(...(await getCenter(cancel)))
    releaseChunks()

    await expect(boundary.getByRole('status')).toHaveText('cancel')
    await expect(page.getByTestId('page-clicks')).toHaveText('1')
  })
})

test('a boundary under the pointer hydrates together with the page', async ({
  page,
}) => {
  const releaseChunks = await holdChunks(page)
  await page.goto('/interaction', { waitUntil: 'domcontentloaded' })
  const boundary = page.getByTestId('default')

  await page.mouse.move(...(await getCenter(boundary)))
  releaseChunks()

  await expect(boundary).toHaveAttribute('data-hydrated', 'true')
})

test('a boundary with the focus hydrates together with the page', async ({
  page,
}) => {
  const releaseChunks = await holdChunks(page)
  await page.goto('/interaction', { waitUntil: 'domcontentloaded' })
  const boundary = page.getByTestId('default')

  await boundary.getByLabel('Name').focus()
  releaseChunks()

  await expect(boundary).toHaveAttribute('data-hydrated', 'true')
})

test('text typed before the boundary is ready stays in the input', async ({
  page,
}) => {
  await openPage(page)
  const releaseChunks = await holdChunks(page)
  const boundary = page.getByTestId('default')
  const input = boundary.getByLabel('Name')

  await input.click()
  await page.keyboard.type('Tan')
  releaseChunks()
  await expect(boundary).toHaveAttribute('data-hydrated', 'true')
  await page.keyboard.type('ner')

  await expect(input).toHaveValue('Tanner')
})

for (const id of ['function-load', 'function-visible']) {
  test(`clicks and links work in the ${id} boundary`, async ({ page }) => {
    await openPage(page)
    const boundary = page.getByTestId(id)
    await expect(boundary).toHaveAttribute('data-hydrated', 'true')

    await boundary.getByRole('button', { name: 'Cancel' }).click()
    await expect(boundary.getByRole('status')).toHaveText('cancel')

    await boundary.getByRole('link').click()
    await expect(page).toHaveURL(new RegExp(`#${id}$`))
  })
}
