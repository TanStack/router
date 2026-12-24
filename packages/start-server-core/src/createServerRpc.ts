import { TSS_SERVER_FUNCTION } from '@tanstack/start-client-core'
import { getServerFnUrl } from '@tanstack/start-client-core/client-rpc'
import type { ServerFnMeta } from '@tanstack/start-client-core'

export const createServerRpc = (
  serverFnMeta: ServerFnMeta,
  splitImportFn: (...args: any) => any,
) => {
  const url = getServerFnUrl(serverFnMeta.id)

  return Object.assign(splitImportFn, {
    url,
    serverFnMeta,
    [TSS_SERVER_FUNCTION]: true,
  })
}
