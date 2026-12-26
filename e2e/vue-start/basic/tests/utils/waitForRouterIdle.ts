import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export async function waitForRouterIdle(page: Page) {
  await expect(page.getByTestId('router-isLoading')).toHaveText('false')
  await expect(page.getByTestId('router-status')).toHaveText('idle')
}
