declare module '#tanstack-start-entry' {
  import type { StartEntry } from './startEntry'

  export const startInstance: StartEntry['startInstance']
}

declare module '#tanstack-router-entry' {
  import type { RouterEntry } from './startEntry'

  export const getRouter: RouterEntry['getRouter']
}

declare module '#tanstack-start-plugin-adapters' {
  import type { AnySerializationAdapter } from '@tanstack/router-core'

  export const pluginSerializationAdapters: Array<AnySerializationAdapter>
  export const hasPluginAdapters: boolean
}

declare module '#tanstack-start-deployment-metadata' {
  import type {
    FetchCarrier,
    NavigationCarrier,
    SubresourceCarrier,
  } from './deployment-metadata'

  export const subresourceCarrier: SubresourceCarrier | null
  export const navigationCarrier: NavigationCarrier | null
  export const fetchCarrier: FetchCarrier | null
}
