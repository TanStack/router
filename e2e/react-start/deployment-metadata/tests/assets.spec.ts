import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import { DEPLOYMENT_ID, QUERY_CARRIER } from '../src/deployment-metadata.config'
import type { Page } from '@playwright/test'

// Assets are only tagged when Vite runs the plugin renderBuiltUrl hooks, which
// it does not if the app sets experimental.renderBuiltUrl.
const assetsTagged =
  process.env.E2E_DEPLOYMENT_METADATA !== 'off' &&
  process.env.E2E_RENDER_BUILT_URL !== 'on'

const assets = [
  { name: 'css url()', pattern: /\/assets\/background-[^/]*\.svg/ },
  { name: 'js imported asset', pattern: /\/assets\/logo-[^/]*\.svg/ },
  { name: 'stylesheet link', pattern: /\/assets\/app-[^/]*\.css/ },
] as const

async function loadAssetUrls(page: Page) {
  const requests = assets.map((asset) =>
    page.waitForRequest((request) => asset.pattern.test(request.url())),
  )
  await page.goto('/')

  return Promise.all(
    requests.map(async (request) => new URL((await request).url())),
  )
}

const lazyChunkPattern = /\/assets\/split-[^/]*\.js/

async function loadLazyChunkUrls(page: Page) {
  const urls: Array<URL> = []
  page.on('request', (request) => {
    if (lazyChunkPattern.test(request.url())) {
      urls.push(new URL(request.url()))
    }
  })

  await page.goto('/')
  await expect(page.getByTestId('hydrated')).toBeAttached()
  await page.getByTestId('link-split').click()
  await expect(page.getByTestId('split-route')).toBeVisible()

  expect(urls.length).toBeGreaterThan(0)
  return urls
}

async function loadModulePreloadUrls(page: Page) {
  await page.goto('/')

  const hrefs = await page
    .locator('link[rel="modulepreload"]')
    .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href))
  expect(hrefs.length).toBeGreaterThan(0)

  return hrefs.map((href) => new URL(href))
}

function trackJsUrlsByPath(page: Page) {
  const urlsByPath = new Map<string, Set<string>>()
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/assets/') || !url.pathname.endsWith('.js')) {
      return
    }
    const urls = urlsByPath.get(url.pathname) ?? new Set<string>()
    urls.add(url.href)
    urlsByPath.set(url.pathname, urls)
  })
  return urlsByPath
}

function expectOneUrlPerPath(urlsByPath: Map<string, Set<string>>) {
  expect(urlsByPath.size).toBeGreaterThan(0)
  for (const [path, urls] of urlsByPath) {
    // Two urls for one file means the browser treats them as two modules,
    // so the chunk is downloaded and executed twice.
    expect([...urls], path).toHaveLength(1)
  }
}

test('requests each js chunk under a single url', async ({ page }) => {
  const urlsByPath = trackJsUrlsByPath(page)

  // Check before waiting for hydration: executing the entry twice breaks it.
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  expectOneUrlPerPath(urlsByPath)

  await expect(page.getByTestId('hydrated')).toBeAttached()
  await page.getByTestId('link-split').click()
  await expect(page.getByTestId('split-route')).toBeVisible()
  expectOneUrlPerPath(urlsByPath)
})

test.describe('deployment metadata assets', () => {
  test.skip(!assetsTagged)

  test('tags built asset urls with the query carrier', async ({ page }) => {
    const urls = await loadAssetUrls(page)

    for (const [index, asset] of assets.entries()) {
      expect(
        urls[index].searchParams.get(QUERY_CARRIER),
        `${asset.name}: ${urls[index]}`,
      ).toBe(DEPLOYMENT_ID)
    }
  })

  test('tags modulepreload urls with the query carrier', async ({ page }) => {
    for (const url of await loadModulePreloadUrls(page)) {
      expect(url.searchParams.get(QUERY_CARRIER), `${url}`).toBe(DEPLOYMENT_ID)
    }
  })

  test('tags lazy route chunk urls with the query carrier', async ({
    page,
  }) => {
    for (const url of await loadLazyChunkUrls(page)) {
      expect(url.searchParams.get(QUERY_CARRIER), `${url}`).toBe(DEPLOYMENT_ID)
    }
  })
})

test.describe('untagged assets', () => {
  test.skip(assetsTagged)

  test('does not tag built asset urls', async ({ page }) => {
    const urls = await loadAssetUrls(page)

    for (const [index, asset] of assets.entries()) {
      expect(urls[index].search, `${asset.name}: ${urls[index]}`).toBe('')
    }
  })

  test('does not tag modulepreload urls', async ({ page }) => {
    for (const url of await loadModulePreloadUrls(page)) {
      expect(url.search, `${url}`).toBe('')
    }
  })

  test('does not tag lazy route chunk urls', async ({ page }) => {
    for (const url of await loadLazyChunkUrls(page)) {
      expect(url.search, `${url}`).toBe('')
    }
  })
})
