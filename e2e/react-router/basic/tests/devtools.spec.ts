import { expect } from '@playwright/test'
import { test } from '@tanstack/router-e2e-utils'
import type { Page } from '@playwright/test'

const modes = ['panel', 'shadow', 'shadow-auto', 'floating'] as const

async function openDevtools(page: Page, mode: (typeof modes)[number]) {
  await page.goto(mode === 'floating' ? '/' : `/?devtools=${mode}`)
  if (mode === 'floating') {
    await page
      .getByRole('button', { name: 'Open TanStack Router Devtools' })
      .click()
  }

  return page.locator('.TanStackRouterDevtoolsPanel')
}

for (const mode of modes) {
  test(`devtools preserve typography and explorer indentation in ${mode} mode`, async ({
    page,
  }) => {
    const panel = await openDevtools(page, mode)
    const router = panel.getByRole('button', { name: /^Router\s*\d+ items/ })
    const state = panel.getByRole('button', { name: /^state\s*\d+ items/ })
    await expect(router).toBeVisible()
    await expect(state).toBeVisible()
    await expect(router).toHaveCSS('font-size', '12px')
    await expect(router).toHaveCSS('gap', '4px')
    await expect(
      panel.getByText('Pathname', { exact: true }).locator('..'),
    ).toHaveCSS('padding-left', '8px')

    const routerBox = await router.boundingBox()
    const stateBox = await state.boundingBox()
    expect(stateBox!.x - routerBox!.x).toBe(18)

    if (mode !== 'floating') {
      await page.addStyleTag({ content: ':root { font-size: 20px; }' })
      await expect(router).toHaveCSS('font-size', '15px')
      await expect(router).toHaveCSS('gap', '5px')

      await page.addStyleTag({
        content: ':root { --tsrd-font-size: 24px; }',
      })
      await expect(router).toHaveCSS('font-size', '18px')
      await expect(router).toHaveCSS('gap', '6px')
    }
  })

  test(`devtools are styled under a CSP that blocks inline style elements in ${mode} mode`, async ({
    page,
  }) => {
    await page.route(
      (url) => url.pathname === '/',
      async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          headers: {
            ...response.headers(),
            'content-security-policy': "style-src-elem 'self'",
          },
        })
      },
    )

    const panel = await openDevtools(page, mode)
    const router = panel.getByRole('button', { name: /^Router\s*\d+ items/ })
    await expect(router).toBeVisible()
    await expect(router).toHaveCSS('font-size', '12px')
    await expect(router).toHaveCSS('gap', '4px')
  })
}

test('embedded devtools panel fits a fixed-height container', async ({
  page,
}) => {
  await page.goto('/long-deps?devtools=embedded')
  // Tailwind's preflight makes buttons transparent; restore a browser-like default.
  await page.addStyleTag({
    content: 'button { background-color: rgb(239, 239, 239) }',
  })
  await page.getByTestId('long-deps-next').click()
  await expect(page.getByText('Long deps page 2')).toBeVisible()

  const embed = page.getByTestId('devtools-embed')
  const panel = embed.locator('.TanStackRouterDevtoolsPanel')
  await expect(panel).toHaveCSS('height', '400px')
  await expect(panel.locator('.tsrd-panel-close-btn')).toHaveCount(0)
  await expect(
    panel.getByRole('button', { name: 'Copy value to clipboard' }),
  ).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

  const row = panel
    .locator('.tsrd-cached-matches-container')
    .getByRole('button', { name: /long-deps.*"page":1/ })
  const id = row.locator('.tsrd-match-id')
  const ticker = row.locator('.tsrd-age-ticker')
  await expect(ticker).toBeVisible()
  const idBox = (await id.boundingBox())!
  const tickerBox = (await ticker.boundingBox())!
  const rowBox = (await row.boundingBox())!
  expect(idBox.x + idBox.width).toBeLessThanOrEqual(tickerBox.x)
  expect(tickerBox.x + tickerBox.width).toBeLessThanOrEqual(
    rowBox.x + rowBox.width,
  )
  expect(await ticker.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )

  await row.click()
  const details = panel.locator('.tsrd-third-container')
  await expect(details.getByText(/"page":1/)).toBeVisible()

  for (const column of [
    panel.locator('.tsrd-second-container'),
    panel.locator('.tsrd-cached-matches-container'),
    details,
  ]) {
    expect(
      await column.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true)
  }

  // Narrow viewports stack the sections; they must share the panel's height.
  await page.setViewportSize({ width: 600, height: 800 })
  await expect(panel.locator('.tsrd-fourth-container')).toBeVisible()
  const stacked = await panel.evaluate((el) => {
    const bottom = el.getBoundingClientRect().bottom
    return {
      overflow: el.scrollHeight - el.clientHeight,
      sections: [
        ...el.querySelectorAll(
          ':scope > :is(.tsrd-first-container, .tsrd-second-container, .tsrd-third-container, .tsrd-fourth-container)',
        ),
      ].map((section) => {
        const rect = section.getBoundingClientRect()
        return { height: rect.height, below: rect.bottom - bottom }
      }),
    }
  })
  expect(stacked.overflow).toBe(0)
  expect(stacked.sections).toHaveLength(4)
  for (const section of stacked.sections) {
    expect(section.height).toBeGreaterThan(0)
    expect(section.below).toBeLessThanOrEqual(0)
  }

  await panel
    .getByRole('button', { name: 'Close TanStack Router Devtools' })
    .click()
  await expect(embed).toHaveCount(0)
})

test('floating devtools keep their height and close button', async ({
  page,
}) => {
  const panel = await openDevtools(page, 'floating')
  await expect(panel).toHaveCSS('height', '500px')
  await expect(panel.locator('.tsrd-panel-close-btn')).toBeVisible()
})
