import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Page } from '@playwright/test'

async function runTest(
  page: Page,
  expectedData: {
    loader: {
      root: 'server' | 'client'
      posts: 'server' | 'client'
      postId: 'server' | 'client'
    }
    context: {
      root: 'server' | 'client'
      posts: 'server' | 'client'
      postId: 'server' | 'client'
    }
  },
) {
  // wait for page to be loaded by waiting for the leaf route to be rendered
  await expect(page.getByTestId('postId-heading')).toContainText('postId')

  // check expectations
  await Promise.all(
    Object.entries(expectedData.loader).map(async ([route, expectedLoader]) => {
      await expect(page.getByTestId(`${route}-loader`)).toContainText(
        expectedLoader,
      )
    }),
  )
  await Promise.all(
    Object.entries(expectedData.context).map(
      async ([route, expectedContext]) => {
        await expect(page.getByTestId(`${route}-context`)).toContainText(
          expectedContext,
        )
      },
    ),
  )
  await expect(page.getByTestId('router-isLoading')).toContainText('false')
  await expect(page.getByTestId('router-status')).toContainText('idle')
}
test.describe('SPA mode', () => {
  test(`directly visiting prerendered /posts/1`, async ({
    page,
  }: {
    page: Page
  }) => {
    await page.goto('/posts/1')
    await runTest(page, {
      loader: {
        root: 'server',
        posts: 'server',
        postId: 'server',
      },
      context: {
        root: 'server',
        posts: 'server',
        postId: 'server',
      },
    })
  })

  test('the links of the shell follow the URL of the page', async ({
    page,
  }: {
    page: Page
  }) => {
    // Hosts answer with the shell when a page was not prerendered.
    await page.route('**/posts/2', (route) =>
      route.fulfill({
        path: 'dist/client/index.html',
        contentType: 'text/html',
      }),
    )
    await page.goto('/posts/2')
    await expect(page.getByTestId('postId-heading')).toContainText('postId')
    const home = page.getByRole('link', { name: 'Home' })
    await expect(home).not.toHaveAttribute('aria-current')
    await expect(home).not.toContainClass('font-bold')

    await home.click()
    await expect(page.getByTestId('home-heading')).toBeVisible()
    await expect(home).toHaveAttribute('aria-current', 'page')
    await expect(home).toContainClass('font-bold')
  })

  test('the shell hydrates at every URL', async ({ page }: { page: Page }) => {
    // Hosts answer with the shell when a page was not prerendered.
    await page.route(/\/(posts\/2|unknown)$/, (route) =>
      route.fulfill({
        path: 'dist/client/index.html',
        contentType: 'text/html',
      }),
    )

    await page.goto('/')
    await expect(page.getByTestId('home-heading')).toBeVisible()
    await page.goto('/posts/2')
    await expect(page.getByTestId('postId-heading')).toBeVisible()
    await page.goto('/unknown')
    await expect(page.getByText('Not Found')).toBeVisible()
  })

  test(`client-side navigation to /posts/1`, async ({
    page,
  }: {
    page: Page
  }) => {
    await page.goto('/')
    const testId = 'link-posts-1'
    await page.getByTestId(testId).click()
    await runTest(page, {
      loader: {
        root: 'server',
        posts: 'client',
        postId: 'client',
      },
      context: {
        root: 'client',
        posts: 'client',
        postId: 'client',
      },
    })
  })

  test('the shell only has the head tags of the root', async ({
    page,
    request,
  }) => {
    const shell = await (await request.get('/')).text()
    expect(shell).toContain('<title>SPA Mode E2E Test</title>')
    expect(shell).not.toContain('The start page')

    await page.goto('/')
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      'The start page',
    )
  })
})
