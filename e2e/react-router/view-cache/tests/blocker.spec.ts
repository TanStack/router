import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  cachesByDefault,
  gotoApp,
  mounts,
  nav,
  printTimings,
  reusesOnPush,
  sidebarLink,
} from './helpers'

test.afterAll(() => printTimings('Blockers & redirects'))

const kept = cachesByDefault && reusesOnPush

test('a kept-alive blocker prompts again after reveal and its Stay keeps the page', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Guarded form')
  await page.getByLabel('Unsaved text').fill('draft')
  await sidebarLink(page, '/xyz').click()
  const prompt = page.getByRole('alertdialog', { name: 'Unsaved changes' })
  await expect(prompt).toContainText('/xyz')
  await prompt.getByRole('button', { name: 'Leave' }).click()
  await expect(page).toHaveURL('/xyz')

  await nav(page, 'Guarded form', 'return to guarded form')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  // Under `revisit: 'fresh'`, the first view stays hidden beside the new one.
  const input = page.getByLabel('Unsaved text').filter({ visible: true })
  await expect(input).toHaveValue(kept ? 'draft' : '')
  expect(await mounts(page, 'guarded')).toBe(kept ? 1 : 2)

  if (!kept) {
    await input.fill('draft')
  }
  await sidebarLink(page, '/xyz').click()
  await prompt.getByRole('button', { name: 'Stay' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page).toHaveURL('/guarded')
})

test('a prompt abandoned by an ignoreBlocker navigation is not shown or replayed on reveal', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Guarded form')
  await page.getByLabel('Unsaved text').fill('draft')
  await sidebarLink(page, 'Home').click()
  await expect(page.getByRole('alertdialog')).toBeVisible()

  await nav(page, '/xyz (ignoreBlocker)')
  await expect(page).toHaveURL('/xyz')
  await nav(page, 'Guarded form', 'return to guarded form')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  // Proceeding the abandoned prompt would navigate to Home on its own.
  await page.waitForTimeout(300)
  await expect(page).toHaveURL('/guarded')
})

test('leaving a blocked page for a <Navigate> route follows the redirect', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Guarded form')
  await page.getByLabel('Unsaved text').fill('draft')
  await sidebarLink(page, 'Redirect to /xyz').click()
  await page
    .getByRole('alertdialog', { name: 'Unsaved changes' })
    .getByRole('button', { name: 'Leave' })
    .click()
  await expect(page).toHaveURL('/xyz')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('a cached route that renders <Navigate> redirects on every visit', async ({
  page,
}) => {
  await gotoApp(page)
  for (let i = 0; i < 2; i++) {
    await sidebarLink(page, 'Redirect to /xyz').click()
    await expect(page).toHaveURL('/xyz')
    await nav(page, 'Home', `home ${i}`)
  }
})
