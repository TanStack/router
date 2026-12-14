import {
  expect,
  test,
  testWithHydration,
} from '../../../streaming-ssr-assertions'
import { createDocument, expectDocuments } from './documents'

test('undefined policy preserves browser and bot defaults', async ({
  baseURL,
}) => {
  await expectDocuments(
    baseURL,
    { mode: 'auto', agent: 'browser', stream: true },
    { mode: 'auto', agent: 'bot', stream: false },
  )
})

test('loader policies reverse the defaults on concurrent requests', async ({
  baseURL,
}) => {
  await expectDocuments(
    baseURL,
    { mode: 'hold', agent: 'browser', stream: false },
    { mode: 'stream', agent: 'bot', stream: true },
  )
})

test('opposite request overrides skip a throwing policy', async ({
  baseURL,
}) => {
  await expectDocuments(
    baseURL,
    { mode: 'stream', agent: 'browser', override: false, stream: false },
    { mode: 'hold', agent: 'bot', override: true, stream: true },
  )
})

test('loader redirects bypass the document policy', async ({ baseURL }) => {
  const response = await fetch(new URL('/page/redirect/test', baseURL), {
    headers: { accept: 'text/html', 'x-fail-policy': 'true' },
    redirect: 'manual',
  })
  expect(response.status).toBe(307)
  expect(response.headers.get('location')).toBe('/')
})

test.describe('deferred failure before serialization', () => {
  test.use({ whitelistErrors: ['Early deferred rejection'] })

  test('an async policy preserves the route error boundary', async ({
    page,
  }) => {
    await page.goto('/page/reject/early')
    await expect(page.getByTestId('error')).toHaveText(
      'Early deferred rejection',
    )
    await page.goto('/')
    await expect(page.getByRole('heading')).toHaveText('Home')
  })
})

test('aborting a pending policy leaves the next request usable', async ({
  baseURL,
}) => {
  const doc = createDocument(baseURL, 'hold')
  const controller = new AbortController()
  const request = fetch(doc.url, {
    headers: { accept: 'text/html', 'x-pause-policy': 'true' },
    signal: controller.signal,
  })
  try {
    await Promise.all([
      expect(request).rejects.toMatchObject({ name: 'AbortError' }),
      doc.waitFor('loader policy').then(() => controller.abort()),
    ])
  } finally {
    await doc.release()
  }
  await expectDocuments(baseURL, { mode: 'stream', agent: 'bot', stream: true })
})

for (const mode of ['stream', 'hold'] as const) {
  testWithHydration(
    `hydrate and navigate after ${mode} rendering`,
    async ({ page, baseURL }) => {
      const errors: Array<string> = []
      page.on('pageerror', (error) => errors.push(error.message))
      const doc = createDocument(baseURL, mode)
      const fallback = page.getByTestId('fallback')
      const pending = async () => {
        try {
          await doc.waitFor('loader policy head suspended')
          if (mode === 'stream') {
            await expect(fallback).toBeVisible()
          }
        } finally {
          await doc.release()
        }
      }
      await Promise.all([page.goto(doc.url.href), pending()])
      await expect(page.getByTestId('shell')).toHaveText(doc.id)
      await expect(page.getByTestId('resolved')).toHaveText(`server:${doc.id}`)
      await expect(fallback).toHaveCount(0)

      const status = page.getByTestId('hydration-status')
      await expect(async () => {
        await page.getByTestId('hydration-check-btn').click()
        await expect(status).toHaveText('hydrated', { timeout: 100 })
      }).toPass({ timeout: 10_000 })
      await page.getByRole('link', { name: 'Home' }).click()
      await expect(page.getByRole('heading')).toHaveText('Home')
      await expect(status).toHaveText('hydrated')
      expect(errors).toEqual([])
    },
  )
}
