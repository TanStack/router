import { createLogger } from '../utils'
import type { Plugin, RenderBuiltUrlHook } from 'vite'

const logger = createLogger('deployment-metadata')

export type DeploymentRenderBuiltUrlPlugin = Plugin & {
  renderBuiltUrl: { handler: RenderBuiltUrlHook }
}

export function deploymentRenderBuiltUrlPlugin(opts: {
  getDeploymentQuery: () => string | undefined
}): DeploymentRenderBuiltUrlPlugin {
  return {
    name: 'tanstack-start:deployment-render-built-url',
    apply: 'build',
    configResolved(config) {
      if (config.experimental.renderBuiltUrl && opts.getDeploymentQuery()) {
        logger.warn(
          'experimental.renderBuiltUrl is configured, so Vite skips plugin renderBuiltUrl hooks and built urls are not tagged with the deployment id. Skew protection for assets and chunks is disabled.',
        )
      }
    },
    renderBuiltUrl: {
      handler(url, info) {
        const query = opts.getDeploymentQuery()

        // Raw specifiers are urls Vite cannot split into parts, such as data: urls.
        if (!query || url.type === 'raw') {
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

        const searchParams = new URLSearchParams(
          'searchParams' in url.value ? url.value.searchParams : undefined,
        )
        for (const [name, value] of new URLSearchParams(query)) {
          searchParams.set(name, value)
        }

        return { type: 'url', value: { ...url.value, searchParams } }
      },
    },
  }
}
