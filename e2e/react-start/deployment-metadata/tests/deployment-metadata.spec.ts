import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import {
  DEPLOYMENT_ID,
  HEADER_CARRIER,
  MISSING,
  QUERY_CARRIER,
} from '../src/deployment-metadata.config'
import type { Page } from '@playwright/test'

const deploymentMetadataEnabled = process.env.E2E_DEPLOYMENT_METADATA !== 'off'

async function gotoHydrated(page: Page) {
  await page.goto('/')
  await expect(page.getByTestId('hydrated')).toBeAttached()
}

test.describe('deployment metadata', () => {
  test.skip(!deploymentMetadataEnabled)

  for (const method of ['post', 'get'] as const) {
    test(`attaches the header carrier to ${method.toUpperCase()} server functions`, async ({
      page,
    }) => {
      await gotoHydrated(page)

      const request = page.waitForRequest((request) =>
        request.url().includes('/_serverFn/'),
      )
      await page.getByTestId(`call-${method}`).click()

      const sent = await request
      expect(sent.headers()[HEADER_CARRIER]).toBe(DEPLOYMENT_ID)
      expect(new URL(sent.url()).searchParams.has(QUERY_CARRIER)).toBe(false)
      await expect(page.getByTestId(`result-${method}`)).toHaveText(
        DEPLOYMENT_ID,
      )
    })
  }

  test('attaches the header carrier to static server function results', async ({
    page,
  }) => {
    await gotoHydrated(page)

    const request = page.waitForRequest((request) =>
      request.url().includes('/__tsr/staticServerFnCache/'),
    )
    await page.getByTestId('link-static').click()

    expect((await request).headers()[HEADER_CARRIER]).toBe(DEPLOYMENT_ID)
    await expect(page.getByTestId('static-result')).toHaveText('static result')
  })

  test('does not attach the carrier to non-server-function requests', async ({
    page,
  }) => {
    await gotoHydrated(page)

    const request = page.waitForRequest((request) =>
      request.url().includes('/api/user-fetch'),
    )
    await page.getByTestId('call-user-fetch').click()

    expect((await request).headers()[HEADER_CARRIER]).toBeUndefined()
    await expect(page.getByTestId('result-user-fetch')).toHaveText(MISSING)
  })
})

test.describe('no deployment metadata', () => {
  test.skip(deploymentMetadataEnabled)

  for (const method of ['post', 'get'] as const) {
    test(`does not attach a carrier to ${method.toUpperCase()} server functions`, async ({
      page,
    }) => {
      await gotoHydrated(page)

      const request = page.waitForRequest((request) =>
        request.url().includes('/_serverFn/'),
      )
      await page.getByTestId(`call-${method}`).click()

      expect((await request).headers()[HEADER_CARRIER]).toBeUndefined()
      await expect(page.getByTestId(`result-${method}`)).toHaveText(MISSING)
    })
  }

  test('does not attach a carrier to static server function results', async ({
    page,
  }) => {
    await gotoHydrated(page)

    const request = page.waitForRequest((request) =>
      request.url().includes('/__tsr/staticServerFnCache/'),
    )
    await page.getByTestId('link-static').click()

    expect((await request).headers()[HEADER_CARRIER]).toBeUndefined()
    await expect(page.getByTestId('static-result')).toHaveText('static result')
  })
})

test.describe('server function form without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  test('submits to serverFn.url with the query carrier', async ({ page }) => {
    test.skip(!deploymentMetadataEnabled)

    await page.goto('/form')

    const action = await page.getByTestId('carrier-form').getAttribute('action')
    expect(new URL(action!, page.url()).searchParams.get(QUERY_CARRIER)).toBe(
      DEPLOYMENT_ID,
    )

    const request = page.waitForRequest((request) =>
      request.url().includes('/_serverFn/'),
    )
    await page.getByTestId('submit-carrier-form').click()

    expect(new URL((await request).url()).searchParams.get(QUERY_CARRIER)).toBe(
      DEPLOYMENT_ID,
    )
    await expect(page.locator('body')).toHaveText(DEPLOYMENT_ID)
  })

  test('submits to an untagged serverFn.url without deployment metadata', async ({
    page,
  }) => {
    test.skip(deploymentMetadataEnabled)

    await page.goto('/form')

    const action = await page.getByTestId('carrier-form').getAttribute('action')
    expect(new URL(action!, page.url()).search).toBe('')

    await page.getByTestId('submit-carrier-form').click()
    await expect(page.locator('body')).toHaveText(MISSING)
  })
})
