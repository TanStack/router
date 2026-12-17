import { expect } from '@playwright/test'
import { apiTest as test } from '@tanstack/router-e2e-utils'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('a focus warms both split modules without fetching posts until hover', async ({
  page,
}) => {
  const link = page.getByRole('link', { name: 'Browse articles' })
  await expect(link).toBeAttached()
  const chunks = new Set<string>()
  const loads: Array<string> = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/posts') {
      loads.push(url.href)
    }
  })
  page.on('requestfinished', (request) => {
    const url = new URL(request.url())
    if (
      request.resourceType() === 'script' &&
      url.pathname.startsWith('/assets/posts-')
    ) {
      chunks.add(url.pathname)
    }
  })
  await link.focus()
  await expect.poll(() => chunks.size).toBe(2)
  // Both requests must already have finished. Join their module evaluation
  // before checking that the split loader hasn't actually been called.
  const exports = await page.evaluate(
    async (paths) => {
      const modules = await Promise.all(paths.map((path) => import(path)))
      return modules.flatMap((mod) => Object.keys(mod)).sort()
    },
    [...chunks],
  )
  expect(exports).toEqual(['component', 'loader'])
  expect(loads).toEqual([])
  await link.hover()
  await expect.poll(() => loads.length).toBe(1)
  await link.click()
  await expect(
    page.getByRole('link', { name: 'sunt aut facere repe' }),
  ).toBeVisible()
  expect(loads).toHaveLength(1)
})

test('hovering a link with preload=intent to a route without a loader should preload route', async ({
  page,
}) => {
  await page.waitForLoadState('networkidle')

  const requestPromise = new Promise<string>((resolve) => {
    page.on('request', (request) => {
      resolve(request.url())
    })
  })

  await page.getByRole('link', { name: 'without-loader' }).hover()
  const url = await requestPromise
  const expectedString =
    process.env.NODE_ENV === 'development'
      ? 'without-loader.tsx?tsr-split'
      : '/assets/without-loader'
  expect(url).toContain(expectedString)
})

test('scrolling into viewport a link with preload=viewport to a route should preload route', async ({
  page,
}) => {
  await page.waitForLoadState('networkidle')

  const [request] = await Promise.all([
    page.waitForRequest(() => true),
    page.getByRole('link', { name: 'viewport-test' }).scrollIntoViewIfNeeded(),
  ])

  const expectedString =
    process.env.NODE_ENV === 'development'
      ? 'viewport-test.tsx?tsr-split'
      : '/assets/viewport-test'
  expect(request.url()).toEqual(expect.stringContaining(expectedString))
})
