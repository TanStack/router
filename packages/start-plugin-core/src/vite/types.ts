import type { ResolvedConfig } from 'vite'
import type { TanStackStartCoreOptions } from '../types'

export interface ViteRscForwardSsrResolverStrategy {
  type: 'vite-rsc-forward'
  sourceEnvironmentName: string
  sourceEntry: string
  exportName: 'getServerFnById'
}

export type SsrResolverStrategy =
  | { type: 'default' }
  | ViteRscForwardSsrResolverStrategy

export type TanStackStartVitePluginCoreOptions = TanStackStartCoreOptions & {
  providerEnvironmentName: string
  ssrResolverStrategy: SsrResolverStrategy
  /**
   * The RSC integration's answer to whether an environment's build is its
   * RSC plugin's scan (`@vitejs/plugin-rsc`: `getPluginApi(config).manager.isScanBuild`),
   * which builds the environment again: none without RSC.
   */
  isRscScanBuild?: (config: ResolvedConfig) => Promise<boolean>
}
