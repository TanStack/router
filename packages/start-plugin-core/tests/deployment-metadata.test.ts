import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createSharedMetadataHelpers } from '@vitejs/shared-metadata-helper'
import {
  SUPPORTED_VDM0001_VERSIONS,
  discoverRequestMetadata,
} from '../src/vite/deployment-metadata'
import {
  applySubresourceCarrierToUrl,
  generateDeploymentMetadataModule,
  resolveDeploymentMetadata,
} from '../src/deployment-metadata-module'

// types
import type { Plugin } from 'vite'
import type {
  DeploymentMetadata,
  DeploymentParticipant,
  RequestMetadataCarrier,
} from '@vitejs/deployment-metadata-types'

const { defineSharedMetadataParticipant: defineDeploymentParticipant } =
  createSharedMetadataHelpers<DeploymentParticipant>('vite/deploymentMetadata')

function provider(metadata: ReadonlyArray<DeploymentMetadata>): Plugin {
  return {
    name: 'test-provider',
    api: {
      ...defineDeploymentParticipant({
        id: '@test/provider',
        getMetadata: () => metadata,
      }),
    },
  }
}

const deploymentRecord = {
  id: 'VDM0001',
  version: 1,
  value: 'dpl_123',
  carriers: [{ type: 'header', name: 'x-deployment-id' }],
  enable: () => {},
} as const

const unsupportedDeploymentRecord = {
  id: 'VDM0001',
  version: Math.max(...SUPPORTED_VDM0001_VERSIONS) + 1,
  value: 'dpl_123',
  carriers: [{ type: 'header', name: 'x-deployment-id' }],
} as unknown as DeploymentMetadata

const headerCarrier = { type: 'header', name: 'x-deployment-id' } as const
const queryCarrier = { type: 'query', name: 'dpl' } as const
const cookieCarrier = {
  type: 'cookie',
  name: '__deployment_id',
} as const satisfies RequestMetadataCarrier
const noopEnable = () => {}

let warn: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  warn.mockRestore()
})

describe('discoverRequestMetadata', () => {
  test('discoverRequestMetadata resolves deployment id', async () => {
    await expect(
      discoverRequestMetadata({ plugins: [provider([deploymentRecord])] }),
    ).resolves.toEqual(deploymentRecord)
  })

  test('discoverRequestMetadata resolves empty deployment id as undefined', async () => {
    await expect(
      discoverRequestMetadata({ plugins: [] }),
    ).resolves.toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  test('discoverRequestMetadata warns when only unsupported VDM0001 versions are advertised', async () => {
    await expect(
      discoverRequestMetadata({
        plugins: [provider([unsupportedDeploymentRecord])],
      }),
    ).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledOnce()

    expect(warn).toHaveBeenCalledWith(
      '[deployment-metadata]',
      '@test/provider advertised VDM0001 v2; TanStack Start supports VDM0001 v1. Skew protection is disabled.',
    )
  })

  test('discoverRequestMetadata prefers a supported version without warning', async () => {
    await expect(
      discoverRequestMetadata({
        plugins: [provider([unsupportedDeploymentRecord, deploymentRecord])],
      }),
    ).resolves.toEqual(deploymentRecord)
    expect(warn).not.toHaveBeenCalled()
  })

  test('discoverRequestMetadata ignores other standards without warning', async () => {
    await expect(
      discoverRequestMetadata({
        plugins: [
          provider([
            {
              id: 'VDM0002',
              version: 1,
            } as unknown as DeploymentMetadata,
          ]),
        ],
      }),
    ).resolves.toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })
})

const resolvedQuery = { type: 'query', query: 'dpl=dpl_123' } as const
const resolvedHeader = {
  type: 'header',
  name: 'x-deployment-id',
  value: 'dpl_123',
} as const

describe('resolveDeploymentMetadata', () => {
  test('uses the header for server function fetches and the query for urls', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [headerCarrier, queryCarrier],
        enable,
      }),
    ).resolves.toEqual({
      subresource: resolvedQuery,
      navigation: resolvedQuery,
      fetch: resolvedHeader,
    })
    expect(enable).toHaveBeenCalledExactlyOnceWith({
      carriers: ['query', 'header'],
    })
    expect(warn).not.toHaveBeenCalled()
  })

  test('uses the query for server function fetches when it is preferred', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [queryCarrier, headerCarrier],
        enable,
      }),
    ).resolves.toEqual({
      subresource: resolvedQuery,
      navigation: resolvedQuery,
      fetch: resolvedQuery,
    })
    expect(enable).toHaveBeenCalledExactlyOnceWith({ carriers: ['query'] })
  })

  test('skips a cookie carrier and uses the query everywhere', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [cookieCarrier, queryCarrier],
        enable,
      }),
    ).resolves.toEqual({
      subresource: resolvedQuery,
      navigation: resolvedQuery,
      fetch: resolvedQuery,
    })
    expect(enable).toHaveBeenCalledExactlyOnceWith({ carriers: ['query'] })
    expect(warn).not.toHaveBeenCalled()
  })

  test('skips a preferred cookie carrier for every request group', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [cookieCarrier, headerCarrier, queryCarrier],
        enable,
      }),
    ).resolves.toEqual({
      subresource: resolvedQuery,
      navigation: resolvedQuery,
      fetch: resolvedHeader,
    })
    expect(enable).toHaveBeenCalledExactlyOnceWith({
      carriers: ['query', 'header'],
    })
  })

  test('uses the first query carrier for every url', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [queryCarrier, { type: 'query', name: 'other' }],
        enable: noopEnable,
      }),
    ).resolves.toEqual({
      subresource: resolvedQuery,
      navigation: resolvedQuery,
      fetch: resolvedQuery,
    })
  })

  test('encodes queries like URLSearchParams', async () => {
    const encoded = { type: 'query', query: 'dpl=dpl+1%262' }

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl 1&2',
        carriers: [queryCarrier],
        enable: noopEnable,
      }),
    ).resolves.toEqual({
      subresource: encoded,
      navigation: encoded,
      fetch: encoded,
    })
  })

  test('resolves a synchronous value producer', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: () => 'dpl_123',
        carriers: [queryCarrier],
        enable: noopEnable,
      }),
    ).resolves.toMatchObject({ subresource: resolvedQuery })
  })

  test('resolves an asynchronous value producer', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: () => Promise.resolve('dpl_123'),
        carriers: [queryCarrier],
        enable: noopEnable,
      }),
    ).resolves.toMatchObject({ subresource: resolvedQuery })
  })

  test('warns that urls are unprotected with only a header carrier', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [cookieCarrier, headerCarrier],
        enable,
      }),
    ).resolves.toEqual({
      subresource: undefined,
      navigation: undefined,
      fetch: resolvedHeader,
    })
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[deployment-metadata]',
      'Deployment metadata has no query carrier (received: cookie, header). Server function calls are protected, but assets, chunks and server function urls used as form actions are not.',
    )
    expect(enable).toHaveBeenCalledExactlyOnceWith({ carriers: ['header'] })
  })

  test('resolves as undefined when no carriers are supported', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [cookieCarrier],
        enable,
      }),
    ).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(
      '[deployment-metadata]',
      'Deployment metadata has no supported carriers (received: cookie; supported: header, query). Skew protection is disabled.',
    )
    expect(enable).not.toHaveBeenCalled()
  })

  test('resolves as undefined when the value is empty', async () => {
    const enable = vi.fn()

    await expect(
      resolveDeploymentMetadata({
        value: '',
        carriers: [headerCarrier],
        enable,
      }),
    ).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(
      '[deployment-metadata]',
      'Deployment metadata has an empty value. Skew protection is disabled.',
    )
    expect(enable).not.toHaveBeenCalled()
  })

  test('resolves as undefined when the value producer returns empty', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: () => Promise.resolve(''),
        carriers: [headerCarrier],
        enable: noopEnable,
      }),
    ).resolves.toBeUndefined()
  })
})

describe('generateDeploymentMetadataModule', () => {
  test('exports one carrier per request group', () => {
    expect(
      generateDeploymentMetadataModule({
        subresource: resolvedQuery,
        navigation: resolvedQuery,
        fetch: resolvedHeader,
      }),
    ).toBe(
      [
        `export const subresourceCarrier = ${JSON.stringify(resolvedQuery)}`,
        `export const navigationCarrier = ${JSON.stringify(resolvedQuery)}`,
        `export const fetchCarrier = ${JSON.stringify(resolvedHeader)}`,
      ].join('\n'),
    )
  })

  test('exports null for groups without a carrier', () => {
    expect(
      generateDeploymentMetadataModule({
        subresource: undefined,
        navigation: undefined,
        fetch: resolvedHeader,
      }),
    ).toBe(
      [
        'export const subresourceCarrier = null',
        'export const navigationCarrier = null',
        `export const fetchCarrier = ${JSON.stringify(resolvedHeader)}`,
      ].join('\n'),
    )
  })

  test('exports null without metadata', () => {
    expect(generateDeploymentMetadataModule(undefined)).toBe(
      [
        'export const subresourceCarrier = null',
        'export const navigationCarrier = null',
        'export const fetchCarrier = null',
      ].join('\n'),
    )
  })
})

describe('applySubresourceCarrierToUrl', () => {
  test('adds the query carrier to a url without search params', () => {
    expect(applySubresourceCarrierToUrl('/assets/main.js', resolvedQuery)).toBe(
      '/assets/main.js?dpl=dpl_123',
    )
  })

  test('replaces an existing param of the same name and keeps the others', () => {
    expect(
      applySubresourceCarrierToUrl(
        '/assets/main.js?dpl=old&v=1',
        resolvedQuery,
      ),
    ).toBe('/assets/main.js?dpl=dpl_123&v=1')
  })

  test('leaves the url unchanged without a carrier', () => {
    expect(applySubresourceCarrierToUrl('/assets/main.js', undefined)).toBe(
      '/assets/main.js',
    )
  })

  test('drops a cookie carrier', () => {
    expect(
      applySubresourceCarrierToUrl('/assets/main.js', { type: 'cookie' }),
    ).toBe('/assets/main.js')
  })
})
