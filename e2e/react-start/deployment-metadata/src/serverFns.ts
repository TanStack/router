import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader, getRequestUrl } from '@tanstack/react-start/server'
import {
  HEADER_CARRIER,
  MISSING,
  QUERY_CARRIER,
} from './deployment-metadata.config'

export const readCarrierPost = createServerFn({ method: 'POST' }).handler(
  () => getRequestHeader(HEADER_CARRIER) ?? MISSING,
)

export const readCarrierGet = createServerFn({ method: 'GET' })
  .validator((data: { id: number }) => data)
  .handler(() => getRequestHeader(HEADER_CARRIER) ?? MISSING)

export const readQueryCarrierForm = createServerFn({ method: 'POST' })
  .validator((data: FormData) => data)
  .handler(
    () =>
      new Response(getRequestUrl().searchParams.get(QUERY_CARRIER) ?? MISSING),
  )
