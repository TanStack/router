import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Page } from '@playwright/test'

/**
 * Opens the page and waits until the outer boundary has hydrated. The code of
 * the nested ones is held back until the returned function is called.
 */
async function openPage(page: Page) {
  let release!: () => void
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/*.js', async (route) => {
    const response = await route.fetch()
    if ((await response.text()).includes('likes: ')) {
      await released
    }
    await route.fulfill({ response })
  })
  await page.goto('/nested', { waitUntil: 'commit' })
  await expect(page.getByTestId('nested-hydrated')).toBeAttached()
  await expect(page.getByTestId('comments')).toHaveAttribute(
    'data-hydrated',
    'true',
  )
  return release
}

async function expectComments(page: Page, comments: Array<string>) {
  await expect(page.getByTestId('comment')).toHaveText(comments)
  await expect(page.getByTestId('static')).toHaveText([
    'Reply to First',
    'Reply to Second',
    'Late',
    'Last',
  ])
}

function getHydratedComments(page: Page) {
  return page.locator('[data-testid="comment"][data-hydrated="true"]')
}

async function expectHydratedComments(page: Page, comments: Array<string>) {
  await expect(getHydratedComments(page)).toHaveCount(comments.length)
  await expectComments(page, comments)
}

test('the server HTML of nested boundaries stays until their code is loaded', async ({
  page,
}) => {
  const releaseNestedCode = await openPage(page)
  const comments = [
    'First, likes: 0',
    'Reply to First, likes: 0',
    'Second, likes: 0',
    'Reply to Second, likes: 0',
    'Late, likes: 0',
    'Last, likes: 0',
  ]

  await expectComments(page, comments)
  releaseNestedCode()
  await expectHydratedComments(page, comments)
})

test('a nested boundary gets the click made while its code loads', async ({
  page,
}) => {
  const releaseNestedCode = await openPage(page)

  // `locator.click()` clicks again when hydration replaces the button.
  const box = await page
    .getByRole('button', { name: /^Second/ })
    .boundingBox({ timeout: 1000 })
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2)
  releaseNestedCode()

  await expectHydratedComments(page, [
    'First, likes: 0',
    'Reply to First, likes: 0',
    'Second, likes: 1',
    'Reply to Second, likes: 0',
    'Late, likes: 0',
    'Last, likes: 0',
  ])
})

test('a nested boundary added on the client shows its fallback', async ({
  page,
}) => {
  const releaseNestedCode = await openPage(page)

  await page.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByText('Loading')).toHaveCount(1)
  await expectComments(page, [
    'First, likes: 0',
    'Reply to First, likes: 0',
    'Second, likes: 0',
    'Reply to Second, likes: 0',
    'Late, likes: 0',
    'Last, likes: 0',
  ])
  releaseNestedCode()

  await expect(page.getByText('Loading')).toHaveCount(0)
  await expectHydratedComments(page, [
    'New, likes: 0',
    'Reply to New, likes: 0',
    'First, likes: 0',
    'Reply to First, likes: 0',
    'Second, likes: 0',
    'Reply to Second, likes: 0',
    'Late, likes: 0',
    'Last, likes: 0',
  ])
})

test('a nested boundary never shows the server HTML of another one', async ({
  page,
}) => {
  await page.goto('/nested-suspense')

  await expect(getHydratedComments(page)).toHaveText(['Present, likes: 0'])
  await expect(page.getByText('Missing')).toHaveCount(0)
})

test('the server HTML of a nested boundary stays while its children suspend', async ({
  page,
}) => {
  await page.goto('/nested-suspense')

  await expect(getHydratedComments(page)).toHaveText(['Present, likes: 0'])
  await expect(page.getByText('Loaded')).toBeVisible()
})
