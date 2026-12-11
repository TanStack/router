import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  cachesByDefault,
  gotoApp,
  measure,
  mounts,
  nav,
  printTimings,
  restoresOnPush,
  visible,
} from './helpers'
import type { Page } from '@playwright/test'

test.afterAll(() => printTimings('Auth, invalidate & clearCache'))

async function login(page: Page, user: string) {
  await measure(page, `log in as ${user}`, () =>
    page.getByRole('button', { name: `Log in as ${user}` }).click(),
  )
  await expect(visible(page, 'account-view')).toHaveAttribute('data-user', user)
}

/** No DOM, form state or text of any account may remain anywhere. */
async function expectNoAccountLeak(page: Page, user: string) {
  await expect(page.getByTestId('account-view')).toHaveCount(0)
  await expect(page.getByLabel('Account note')).toHaveCount(0)
  expect(await page.content()).not.toContain(`secret of ${user}`)
}

test('logout via clearCache() drops every hidden account view', async ({
  page,
}) => {
  await gotoApp(page)
  await nav(page, 'Account', 'account → login redirect')
  await expect(visible(page, 'login')).toBeVisible()
  await login(page, 'alice')
  await page.getByLabel('Account note').fill('alice private note')
  await nav(page, '/xyz')

  await nav(page, 'Account')
  await measure(page, 'log out', () =>
    page.getByRole('button', { name: 'Log out (clearCache)' }).click(),
  )
  await expect(visible(page, 'login')).toBeVisible()
  await expectNoAccountLeak(page, 'alice')

  await page.goBack()
  await expect(visible(page, 'login')).toBeVisible()
  await expectNoAccountLeak(page, 'alice')

  await login(page, 'bob')
  await expect(page.getByLabel('Account note')).toHaveValue('')
  await expect(visible(page, 'account-secret')).toHaveText('secret of bob')
  // A kept-alive view (revealed by the push back to Account) never remounts.
  expect(await mounts(page, 'account')).toBe(
    cachesByDefault && restoresOnPush ? 2 : 3,
  )
})

test('invalidate() re-runs guards for hidden and visible views', async ({
  page,
}) => {
  await gotoApp(page, '/login')
  await login(page, 'alice')
  await nav(page, '/xyz')
  await measure(page, 'expire session (invalidate)', () =>
    page.getByRole('button', { name: 'Expire session (invalidate)' }).click(),
  )
  await expectNoAccountLeak(page, 'alice')

  await nav(page, 'Account', 'account after expiry')
  await expect(visible(page, 'login')).toBeVisible()
  await expectNoAccountLeak(page, 'alice')
})

test('invalidate() on the visible account redirects to login', async ({
  page,
}) => {
  await gotoApp(page, '/login')
  await login(page, 'bob')
  await page
    .getByRole('button', { name: 'Expire session here (invalidate)' })
    .click()
  await expect(visible(page, 'login')).toBeVisible()
  await expectNoAccountLeak(page, 'bob')
})
