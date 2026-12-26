import { randomUUID } from 'node:crypto'
import { devices } from '@playwright/test'
import {
  expect,
  expectRouterHydrationMarkers,
} from '../../../streaming-ssr-assertions'

type Scenario = {
  mode: 'auto' | 'stream' | 'hold'
  agent: 'browser' | 'bot'
  override?: boolean
  stream: boolean
}

export function createDocument(
  baseURL: string | undefined,
  mode: Scenario['mode'],
) {
  const id = randomUUID()
  const gate = new URL(`/gate/${id}`, baseURL)
  return {
    id,
    url: new URL(`/page/${mode}/${id}`, baseURL),
    async waitFor(events: string) {
      await expect
        .poll(async () => {
          const response = await fetch(gate, {
            signal: AbortSignal.timeout(5000),
          })
          return response.text()
        })
        .toBe(events)
    },
    async release() {
      const response = await fetch(gate, {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
      })
      expect(response.status).toBe(204)
    },
  }
}

const fallback = 'data-testid="fallback"'
const resolved = 'data-testid="resolved"'

export async function expectDocuments(
  baseURL: string | undefined,
  ...scenarios: Array<Scenario>
) {
  const documents = scenarios.map((scenario) => ({
    ...createDocument(baseURL, scenario.mode),
    ...scenario,
    html: '',
  }))

  const reads = documents.map(async (doc) => {
    const headers = new Headers({
      accept: 'text/html',
      'accept-encoding': 'identity',
      'user-agent':
        doc.agent === 'bot' ? 'Googlebot' : devices['Desktop Chrome'].userAgent,
    })
    if (doc.override !== undefined) {
      headers.set('x-render-override', String(doc.override))
      headers.set('x-fail-policy', 'true')
    }
    const response = await fetch(doc.url, {
      headers,
      signal: AbortSignal.timeout(12_000),
    })
    expect(response.status).toBe(200)
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        doc.html += decoder.decode()
        break
      }
      doc.html += decoder.decode(value, { stream: true })
    }
  })

  // Keep every dependency pending until all requests have actually suspended.
  async function checkPending() {
    try {
      await Promise.all(
        documents.map(async (doc) => {
          await doc.waitFor(
            doc.override === undefined
              ? 'loader policy head suspended'
              : 'loader head suspended',
          )
          if (doc.stream) {
            await expect.poll(() => doc.html).toContain(fallback)
          }
        }),
      )
      for (const doc of documents) {
        if (doc.stream) {
          expect(doc.html).toContain(`data-testid="shell">${doc.id}</h1>`)
        } else {
          expect(doc.html).not.toContain('data-testid="shell"')
        }
        expect(doc.html).not.toContain(resolved)
        expect(doc.html).not.toContain('</body>')
      }
    } finally {
      await Promise.all(documents.map((doc) => doc.release()))
    }
  }

  await Promise.all([...reads, checkPending()])

  for (const doc of documents) {
    expect(doc.html).toContain(`data-testid="shell">${doc.id}</h1>`)
    expect(doc.html).toContain(`${resolved}>server:${doc.id}</p>`)
    if (!doc.stream) {
      expect(doc.html).not.toContain(fallback)
      expect(doc.html).not.toContain('$RC(')
    }
    for (const other of documents) {
      if (other !== doc) {
        expect(doc.html).not.toContain(other.id)
      }
    }
    expectRouterHydrationMarkers(doc.html)
    const close = doc.html.indexOf('</body>')
    const deferredData = doc.html.indexOf(`"server:${doc.id}"`)
    expect(deferredData).toBeGreaterThan(-1)
    expect(deferredData).toBeLessThan(close)
    expect(doc.html.indexOf('</html>')).toBeGreaterThan(close)
  }
}
