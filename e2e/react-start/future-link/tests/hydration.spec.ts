import { expect } from '@playwright/test'
import { collectBrowserErrors, test } from '@tanstack/router-e2e-utils'

test('hydrates server links in place and reuses the product preload', async ({
  page,
}) => {
  const errors = collectBrowserErrors(page)
  const catalog = page.getByRole('link', { name: 'Catalog' })
  const featured = page.getByRole('link', { name: 'Featured' })
  const product = page.getByRole('link', { name: 'Product 42' })
  const hydrated = page.getByTestId('catalog-hydrated')

  // Inspect the same document before and after the client entry runs.
  const scripts = Promise.withResolvers<void>()
  await page.route('**/*.js', async (route) => {
    await scripts.promise
    await route.continue()
  })
  const response = await page.goto('/products#featured', {
    waitUntil: 'commit',
  })
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('link')).toHaveCount(3)
  const anchors = await page.evaluateHandle(() => Array.from(document.links))
  const hrefs = () =>
    anchors.evaluate((links) =>
      links.map(
        (link, i) => link === document.links[i] && link.getAttribute('href'),
      ),
    )
  const destinations = ['/products', '/products#featured', '/products/42']
  try {
    expect(await hrefs()).toEqual(destinations)
    await expect(catalog).toHaveAttribute('aria-current', 'page')
    await expect(featured).toHaveText('Featured')
    await expect(featured).not.toHaveAttribute('aria-current')
    await expect(hydrated).not.toBeAttached()
  } finally {
    scripts.resolve()
  }

  await expect(hydrated).toBeAttached()
  expect(await hrefs()).toEqual(destinations)
  await expect(featured).toHaveText('Featured (current)')
  await expect(featured).toHaveAttribute('aria-current', 'location')
  await expect(catalog).toHaveAttribute('aria-current', 'page')
  await expect(product).not.toHaveAttribute('aria-current')
  await catalog.click()
  await expect(page).toHaveURL('/products')
  await expect(featured).not.toHaveAttribute('aria-current')
  const loads = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType('mark')
        .map((mark) => mark.name)
        .filter((name) => name.startsWith('product:')),
    )
  expect(await loads()).toEqual([])
  await product.focus()
  await expect.poll(loads).toEqual(['product:preload'])
  await expect(page).toHaveURL('/products')
  await product.click()
  await expect(page).toHaveURL('/products/42')
  await expect(page.getByRole('heading')).toHaveText('Product 42')
  await expect(product).toHaveAttribute('aria-current', 'page')
  await expect(catalog).not.toHaveAttribute('aria-current')
  await expect(featured).not.toHaveAttribute('aria-current')
  expect(await loads()).toEqual(['product:preload'])
  expect(await hrefs()).toEqual(destinations)
  expect(errors).toEqual([])
})
