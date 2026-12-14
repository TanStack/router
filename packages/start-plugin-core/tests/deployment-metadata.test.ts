import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { createSharedMetadataHelpers } from '@vitejs/shared-metadata-helper'
import {
  SUPPORTED_VDM0001_VERSIONS,
  discoverRequestMetadata,
} from '../src/vite/deployment-metadata'
import {
  generateDeploymentMetadataModule,
  getDeploymentQuery,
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

describe('resolveDeploymentMetadata', () => {
  const headerCarrier = { type: 'header', name: 'x-deployment-id' } as const
  const queryCarrier = { type: 'query', name: '__deployment_id' } as const
  const cookieCarrier = {
    type: 'cookie',
    name: '__deployment_id',
  } as unknown as RequestMetadataCarrier
  const noopEnable = () => {}

  test('resolves a string value', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [headerCarrier, queryCarrier],
        enable: noopEnable,
      }),
    ).resolves.toEqual({
      value: 'dpl_123',
      carriers: [headerCarrier, queryCarrier],
    })
  })

  test('resolves a synchronous value producer', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: () => 'dpl_123',
        carriers: [headerCarrier],
        enable: noopEnable,
      }),
    ).resolves.toEqual({ value: 'dpl_123', carriers: [headerCarrier] })
  })

  test('resolves an asynchronous value producer', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: () => Promise.resolve('dpl_123'),
        carriers: [headerCarrier],
        enable: noopEnable,
      }),
    ).resolves.toEqual({ value: 'dpl_123', carriers: [headerCarrier] })
  })

  test('drops unsupported carrier types and keeps preference order', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [cookieCarrier, queryCarrier, headerCarrier],
        enable: noopEnable,
      }),
    ).resolves.toEqual({
      value: 'dpl_123',
      carriers: [queryCarrier, headerCarrier],
    })
    expect(warn).not.toHaveBeenCalled()
  })

  test('resolves as undefined when no carriers are supported', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: 'dpl_123',
        carriers: [cookieCarrier],
        enable: noopEnable,
      }),
    ).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(
      '[deployment-metadata]',
      'Deployment metadata has no supported carriers (received: cookie; supported: header, query). Skew protection is disabled.',
    )
  })

  test('resolves as undefined when the value is empty', async () => {
    await expect(
      resolveDeploymentMetadata({
        value: '',
        carriers: [headerCarrier],
        enable: noopEnable,
      }),
    ).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith(
      '[deployment-metadata]',
      'Deployment metadata has an empty value. Skew protection is disabled.',
    )
  })

  test('enables the provider with the supported carrier types', async () => {
    const enable = vi.fn()

    await resolveDeploymentMetadata({
      value: 'dpl_123',
      carriers: [cookieCarrier, queryCarrier, headerCarrier],
      enable,
    })

    expect(enable).toHaveBeenCalledExactlyOnceWith({
      carriers: ['query', 'header'],
    })
  })

  test('does not enable the provider when the value is empty', async () => {
    const enable = vi.fn()

    await resolveDeploymentMetadata({
      value: '',
      carriers: [headerCarrier],
      enable,
    })

    expect(enable).not.toHaveBeenCalled()
  })

  test('does not enable the provider when no carriers are supported', async () => {
    const enable = vi.fn()

    await resolveDeploymentMetadata({
      value: 'dpl_123',
      carriers: [cookieCarrier],
      enable,
    })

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
  test('exports the resolved metadata as an object literal', () => {
    const metadata = {
      value: 'dpl_123',
      carriers: [{ type: 'header', name: 'x-deployment-id' }],
    } as const

    expect(generateDeploymentMetadataModule(metadata)).toBe(
      `export const deploymentMetadata = ${JSON.stringify(metadata)}`,
    )
  })

  test('exports null without metadata', () => {
    expect(generateDeploymentMetadataModule(undefined)).toBe(
      'export const deploymentMetadata = null',
    )
  })
})

describe('getDeploymentQuery', () => {
  const headerCarrier = { type: 'header', name: 'x-deployment-id' } as const
  const queryCarrier = { type: 'query', name: 'dpl' } as const

  test('encodes the first query carrier like URLSearchParams', () => {
    expect(
      getDeploymentQuery({
        value: 'dpl 123',
        carriers: [headerCarrier, queryCarrier],
      }),
    ).toBe('dpl=dpl+123')
  })

  test('returns undefined without a query carrier', () => {
    expect(
      getDeploymentQuery({ value: 'dpl_123', carriers: [headerCarrier] }),
    ).toBeUndefined()
  })
})
