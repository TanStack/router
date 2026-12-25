import { createLogger } from './utils'
import type {
  RequestMetadata,
  RequestMetadataCarrier,
} from '@vitejs/deployment-metadata-types'

type QueryCarrier = {
  type: 'query'
  query: string
}

type HeaderCarrier = { type: 'header'; name: string; value: string }

type CookieCarrier = { type: 'cookie' }

export type SubresourceCarrier = QueryCarrier | CookieCarrier
export type NavigationCarrier = QueryCarrier | CookieCarrier
export type FetchCarrier = HeaderCarrier | QueryCarrier | CookieCarrier

export type RequestMetadataSource = Pick<
  RequestMetadata,
  'value' | 'carriers' | 'enable'
>

export type ResolvedDeploymentMetadata = {
  subresource?: SubresourceCarrier
  navigation?: NavigationCarrier
  fetch?: FetchCarrier
}

type CarrierType = RequestMetadataCarrier['type']

const REQUEST_GROUP_CARRIERS = {
  subresource: ['query', 'cookie'],
  navigation: ['query', 'cookie'],
  fetch: ['header', 'query', 'cookie'],
} as const satisfies Record<string, ReadonlyArray<CarrierType>>

const IMPLEMENTED_CARRIERS: ReadonlySet<CarrierType> = new Set([
  'header',
  'query',
])

type RequestGroup = keyof typeof REQUEST_GROUP_CARRIERS

const logger = createLogger('deployment-metadata')

export function generateDeploymentMetadataModule(
  deploymentMetadata: ResolvedDeploymentMetadata | undefined,
): string {
  return [
    `export const subresourceCarrier = ${JSON.stringify(deploymentMetadata?.subresource ?? null)}`,
    `export const navigationCarrier = ${JSON.stringify(deploymentMetadata?.navigation ?? null)}`,
    `export const fetchCarrier = ${JSON.stringify(deploymentMetadata?.fetch ?? null)}`,
  ].join('\n')
}

function chooseCarrier(
  carriers: ReadonlyArray<RequestMetadataCarrier>,
  group: RequestGroup,
): RequestMetadataCarrier | undefined {
  const accepted: ReadonlyArray<CarrierType> = REQUEST_GROUP_CARRIERS[group]

  return carriers.find(
    (carrier) =>
      accepted.includes(carrier.type) && IMPLEMENTED_CARRIERS.has(carrier.type),
  )
}

function toQueryCarrier(
  carrier: RequestMetadataCarrier | undefined,
  value: string,
): QueryCarrier | undefined {
  return carrier?.type === 'query'
    ? {
        type: 'query',
        query: new URLSearchParams({ [carrier.name]: value }).toString(),
      }
    : undefined
}

function toFetchCarrier(
  carrier: RequestMetadataCarrier | undefined,
  value: string,
): FetchCarrier | undefined {
  return carrier?.type === 'header'
    ? { type: 'header', name: carrier.name, value }
    : toQueryCarrier(carrier, value)
}

export async function resolveDeploymentMetadata(
  metadata: RequestMetadataSource,
): Promise<ResolvedDeploymentMetadata | undefined> {
  const value =
    typeof metadata.value === 'function'
      ? await metadata.value()
      : metadata.value

  if (!value) {
    logger.warn(
      'Deployment metadata has an empty value. Skew protection is disabled.',
    )

    return undefined
  }

  const received = metadata.carriers.map((carrier) => carrier.type).join(', ')
  const subresource = chooseCarrier(metadata.carriers, 'subresource')
  const navigation = chooseCarrier(metadata.carriers, 'navigation')
  const fetch = chooseCarrier(metadata.carriers, 'fetch')

  const chosenTypes = new Set(
    [subresource, navigation, fetch]
      .filter((carrier) => carrier !== undefined)
      .map((carrier) => carrier.type),
  )

  if (chosenTypes.size === 0) {
    logger.warn(
      `Deployment metadata has no supported carriers (received: ${received}; supported: ${[...IMPLEMENTED_CARRIERS].join(', ')}). Skew protection is disabled.`,
    )

    return undefined
  }

  if (!subresource || !navigation) {
    logger.warn(
      `Deployment metadata has no query carrier (received: ${received}). Server function calls are protected, but assets, chunks and server function urls used as form actions are not.`,
    )
  }

  // The provider only turns on its side of skew protection (e.g. edge routing
  // config) for the carrier types the framework reports it applies.
  metadata.enable({ carriers: [...chosenTypes] })

  return {
    subresource: toQueryCarrier(subresource, value),
    navigation: toQueryCarrier(navigation, value),
    fetch: toFetchCarrier(fetch, value),
  }
}

export function applySubresourceCarrier(
  searchParams: URLSearchParams,
  carrier: SubresourceCarrier | undefined,
): URLSearchParams {
  if (carrier) {
    switch (carrier.type) {
      case 'query':
        for (const [name, value] of new URLSearchParams(carrier.query)) {
          searchParams.set(name, value)
        }
        break
      case 'cookie':
        break
    }
  }

  return searchParams
}

export function applySubresourceCarrierToUrl(
  url: string,
  carrier: SubresourceCarrier | undefined,
): string {
  if (!carrier) {
    return url
  }

  const searchIndex = url.indexOf('?')
  const path = searchIndex === -1 ? url : url.slice(0, searchIndex)
  const search = applySubresourceCarrier(
    new URLSearchParams(searchIndex === -1 ? '' : url.slice(searchIndex + 1)),
    carrier,
  ).toString()

  return search ? `${path}?${search}` : path
}
