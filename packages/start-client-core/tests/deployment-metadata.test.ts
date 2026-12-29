import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runWithStartContext } from '@tanstack/start-storage-context'
import { createClientRpc } from '../src/client-rpc/createClientRpc'
import { X_TSS_RAW_RESPONSE } from '../src/constants'
import type {
  FetchCarrier,
  NavigationCarrier,
} from '../src/deployment-metadata'

// Stands in for the module the Start plugin generates at build time.
const deploymentMetadataModule = vi.hoisted(() => ({
  navigation: null as NavigationCarrier | null,
  fetch: null as FetchCarrier | null,
}))

vi.mock('#tanstack-start-deployment-metadata', () => ({
  subresourceCarrier: null,
  get navigationCarrier() {
    return deploymentMetadataModule.navigation
  },
  get fetchCarrier() {
    return deploymentMetadataModule.fetch
  },
}))

const queryCarrier = { type: 'query', query: 'dpl=dpl_123' } as const
const headerCarrier = {
  type: 'header',
  name: 'x-deployment-id',
  value: 'dpl_123',
} as const

const fetchSpy = vi.fn(
  async (_url: string, _requestInit?: RequestInit) =>
    new Response(null, { headers: { [X_TSS_RAW_RESPONSE]: 'true' } }),
)

async function callServerFn(first: Record<string, unknown>) {
  const serverFn = createClientRpc('test')

  await runWithStartContext({ startOptions: undefined } as any, () =>
    serverFn(first),
  )

  const [requestUrl, requestInit] = fetchSpy.mock.calls[0]!
  return {
    fnUrl: serverFn.url,
    requestUrl,
    headers: new Headers(requestInit?.headers),
  }
}

beforeEach(() => {
  vi.stubEnv('TSS_SERVER_FN_BASE', '/_serverFn/')
  vi.stubGlobal('fetch', fetchSpy)
})

afterEach(() => {
  deploymentMetadataModule.navigation = null
  deploymentMetadataModule.fetch = null
  fetchSpy.mockClear()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('createClientRpc deployment metadata', () => {
  it('tags serverFn.url with the query and fetches the untagged url with the preferred header', async () => {
    deploymentMetadataModule.navigation = queryCarrier
    deploymentMetadataModule.fetch = headerCarrier

    const { fnUrl, requestUrl, headers } = await callServerFn({
      method: 'POST',
    })

    expect(fnUrl).toBe('/_serverFn/test?dpl=dpl_123')
    expect(requestUrl).toBe('/_serverFn/test')
    expect(headers.get('x-deployment-id')).toBe('dpl_123')
  })

  it('fetches the tagged url without a header when the query is preferred', async () => {
    const encoded = { type: 'query', query: 'dpl=dpl+1%262' } as const
    deploymentMetadataModule.navigation = encoded
    deploymentMetadataModule.fetch = encoded

    const { fnUrl, requestUrl, headers } = await callServerFn({
      method: 'POST',
    })

    expect(fnUrl).toBe('/_serverFn/test?dpl=dpl+1%262')
    expect(requestUrl).toBe(fnUrl)
    expect(
      new URL(requestUrl, 'http://localhost').searchParams.get('dpl'),
    ).toBe('dpl 1&2')
    expect(headers.has('x-deployment-id')).toBe(false)
  })

  it('keeps the GET payload after the query', async () => {
    deploymentMetadataModule.fetch = queryCarrier

    const { requestUrl } = await callServerFn({
      method: 'GET',
      data: { id: 1 },
    })

    const url = new URL(requestUrl, 'http://localhost')
    expect(url.searchParams.getAll('dpl')).toEqual(['dpl_123'])
    expect(url.searchParams.has('payload')).toBe(true)
  })

  it('sends only the header when there is no query carrier', async () => {
    deploymentMetadataModule.fetch = headerCarrier

    const { fnUrl, requestUrl, headers } = await callServerFn({
      method: 'POST',
    })

    expect(fnUrl).toBe('/_serverFn/test')
    expect(requestUrl).toBe('/_serverFn/test')
    expect(headers.get('x-deployment-id')).toBe('dpl_123')
  })

  it('drops cookie carriers', async () => {
    deploymentMetadataModule.navigation = { type: 'cookie' }
    deploymentMetadataModule.fetch = { type: 'cookie' }

    const { fnUrl, requestUrl, headers } = await callServerFn({
      method: 'POST',
    })

    expect(fnUrl).toBe('/_serverFn/test')
    expect(requestUrl).toBe('/_serverFn/test')
    expect(headers.has('x-deployment-id')).toBe(false)
  })

  it('leaves urls and headers untouched without deployment metadata', async () => {
    const { fnUrl, requestUrl, headers } = await callServerFn({
      method: 'POST',
    })

    expect(fnUrl).toBe('/_serverFn/test')
    expect(requestUrl).toBe('/_serverFn/test')
    expect(headers.has('x-deployment-id')).toBe(false)
  })
})
