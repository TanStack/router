import {
  expect,
  test,
  testWithHydration,
} from '../../../streaming-ssr-assertions'

test.describe('App scripts in inert elements', () => {
  for (const element of ['template', 'noscript']) {
    testWithHydration(
      `deferred data arrives when a <${element}> with a script streams in`,
      async ({ page }) => {
        await page.goto(`/inert-scripts/${element}`)

        await expect(page.getByTestId('streamed-content')).toBeVisible()
        await expect(page.getByTestId('client-data')).toHaveText(
          'Deferred data loaded! (source: server)',
        )
      },
    )
  }
})
