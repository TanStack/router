import { createServer } from 'node:http'
import { devices } from '@playwright/test'
import { expect, test } from '../streaming-ssr-assertions'
import type { AddressInfo } from 'node:net'

// WebKit is the browser that can hold the client entry back until the document
// has ended, so this file always runs there.
test.use({ ...devices['Desktop Safari'] })

/** Serves the app, but keeps the end of every document back until `finish()`. */
async function serveUnfinishedDocuments(appUrl: string) {
  let finish = () => {}

  const server = createServer(async (request, response) => {
    const appResponse = await fetch(new URL(request.url!, appUrl), {
      headers: {
        accept: request.headers.accept ?? '*/*',
        'user-agent': request.headers['user-agent'] ?? '',
      },
    })
    const contentType = appResponse.headers.get('content-type') ?? ''
    const content = Buffer.from(await appResponse.arrayBuffer())

    if (contentType.startsWith('text/html')) {
      const documentEnd = content.lastIndexOf('</body>')
      finish = () => response.end(content.subarray(documentEnd))
      response.writeHead(appResponse.status, { 'content-type': contentType })
      response.write(content.subarray(0, documentEnd))
    } else {
      response.writeHead(appResponse.status, {
        'content-type': contentType,
        'cache-control': 'max-age=3600',
      })
      response.end(content)
    }
  })

  await new Promise<void>((resolve) => server.listen(0, resolve))

  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}`,
    finish: () => finish(),
    close: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

test('the app starts while the document is still loading', async ({
  page,
  baseURL,
}) => {
  const server = await serveUnfinishedDocuments(baseURL!)
  const status = page.getByTestId('hydration-status')

  try {
    // The entry is only held back when it is ready before the first paint. The
    // first visit fills the cache, and one of the later ones could be lucky.
    for (let visit = 0; visit < 5; visit++) {
      await page.goto(`${server.url}/sync-only`, { waitUntil: 'commit' })
      await expect(async () => {
        await page.getByTestId('hydration-check-btn').click()
        await expect(status).toHaveText('hydrated', { timeout: 100 })
      }).toPass({ timeout: 10_000 })
      expect(await page.evaluate(() => document.readyState)).toBe('loading')

      server.finish()
      await page.waitForLoadState('load')
      await expect(status).toHaveText('hydrated')
    }
  } finally {
    server.close()
  }
})
