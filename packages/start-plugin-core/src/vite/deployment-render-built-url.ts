import { applySubresourceCarrier } from '../deployment-metadata-module'
import { createLogger } from '../utils'
import type { Plugin, RenderBuiltUrlHook } from 'vite'
import type { SubresourceCarrier } from '../deployment-metadata-module'

const logger = createLogger('deployment-metadata')

export type DeploymentRenderBuiltUrlPlugin = Plugin & {
  renderBuiltUrl: { handler: RenderBuiltUrlHook }
}

export function deploymentRenderBuiltUrlPlugin(opts: {
  getSubresourceCarrier: () => SubresourceCarrier | undefined
}): DeploymentRenderBuiltUrlPlugin {
  return {
    name: 'tanstack-start:deployment-render-built-url',
    apply: 'build',
    configResolved(config) {
      if (config.experimental.renderBuiltUrl && opts.getSubresourceCarrier()) {
        logger.warn(
          'experimental.renderBuiltUrl is configured, so Vite skips plugin renderBuiltUrl hooks and built urls are not tagged with the deployment id. Skew protection for assets and chunks is disabled.',
        )
      }
    },
    renderBuiltUrl: {
      handler(url, info) {
        const carrier = opts.getSubresourceCarrier()

        // Raw specifiers are urls Vite cannot split into parts, such as data: urls.
        if (!carrier || url.type === 'raw') {
          return url
        }

        // Server chunks import each other from disk. A query there would load
        // the same file as a second module instance.
        if (
          (info.type === 'static-import' || info.type === 'dynamic-import') &&
          this.environment.config.consumer === 'server'
        ) {
          return url
        }

        const searchParams = applySubresourceCarrier(
          new URLSearchParams(
            'searchParams' in url.value ? url.value.searchParams : undefined,
          ),
          carrier,
        )

        return { type: 'url', value: { ...url.value, searchParams } }
      },
    },
  }
}
