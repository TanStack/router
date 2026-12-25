import { expect, test } from '@playwright/test'

for (const [name, scriptUrl] of [
  [
    'closing script tag',
    '</script><script>document.documentElement.setAttribute("data-asset-url-executed","yes")</script><script type="module">/*',
  ],
  [
    'quoted attribute',
    '"><script>document.documentElement.setAttribute("data-asset-url-executed","yes")</script><script src="',
  ],
] as const) {
  test(`transformed script URLs preserve a ${name} as text`, async ({
    page,
  }) => {
    await page.setExtraHTTPHeaders({ 'x-test-script-url': scriptUrl })
    // The URLs deliberately do not identify loadable modules. Keep the page's
    // real inline scripts enabled so an accidentally injected script would run.
    await page.route('**/*', (route) => {
      if (route.request().resourceType() === 'script') {
        return route.abort()
      }
      return route.continue()
    })

    const response = await page.goto('/')
    expect(response?.status()).toBe(200)
    await expect(page.getByTestId('home-heading')).toHaveText('Welcome Home')

    const preloads = await page
      .locator('link[rel="modulepreload"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    expect(preloads).toContain(scriptUrl)

    const html = await response!.text()
    const clientEntry = html.match(/import\(("(?:[^"\\]|\\.)*")\)/)
    expect(JSON.parse(clientEntry![1]!)).toBe(`./${scriptUrl}`)

    await expect(page.locator('html')).not.toHaveAttribute(
      'data-asset-url-executed',
      'yes',
    )
    expect(
      await page.locator('script:not([src])').allTextContents(),
    ).not.toContain(
      'document.documentElement.setAttribute("data-asset-url-executed","yes")',
    )
  })
}
