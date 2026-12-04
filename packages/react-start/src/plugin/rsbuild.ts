import { tanStackStartRsbuild } from '@tanstack/start-plugin-core/rsbuild'
import {
  assertRscReact,
  nodeResolvedReact,
  reactStartDefaultEntryPaths,
} from './shared'
import type {
  TanStackStartRsbuildInputConfig,
  TanStackStartRsbuildPluginCoreOptions,
} from '@tanstack/start-plugin-core/rsbuild'
import type { RsbuildPlugin } from '@rsbuild/core'

export function tanstackStart(
  options?: TanStackStartRsbuildInputConfig & { rsc?: { enabled?: boolean } },
): RsbuildPlugin {
  const rscEnabled = options?.rsc?.enabled ?? false

  let corePluginOpts: TanStackStartRsbuildPluginCoreOptions = {
    framework: 'react',
    defaultEntryPaths: reactStartDefaultEntryPaths,
  }

  if (rscEnabled) {
    const rscConfig = configureRscRsbuild()
    corePluginOpts = {
      ...corePluginOpts,
      serializationAdapters: rscConfig.serializationAdapters,
      rsc: rscConfig.rsc,
    }
  }

  const plugin = tanStackStartRsbuild(corePluginOpts, options)
  return rscEnabled
    ? {
        ...plugin,
        setup(api) {
          // (Node's resolution from the root, not Rspack's: no compiler
          // exists yet, and its RSC plugins need React first. KNOWN-BUGS:
          // an alias of react is not followed)
          assertRscReact(
            api.context.rootPath,
            nodeResolvedReact(api.context.rootPath),
          )
          return plugin.setup(api)
        },
      }
    : plugin
}

/**
 * Configure RSC options for the rsbuild adapter.
 *
 * Returns serialization adapters and core RSC options.
 *
 * The SSR resolver strategy is intentionally NOT changed from 'default' —
 * in the rspack layered model, SSR and RSC live in the same
 * compilation so they share the same resolver file. No forwarding needed.
 */
function configureRscRsbuild(): {
  serializationAdapters: TanStackStartRsbuildPluginCoreOptions['serializationAdapters']
  rsc: NonNullable<TanStackStartRsbuildPluginCoreOptions['rsc']>
} {
  return {
    serializationAdapters: [
      {
        client: {
          module: '@tanstack/react-start/rsc/serialization/client',
          export: 'rscSerializationAdapter',
          isFactory: true,
        },
        server: {
          module: '@tanstack/react-start/rsc/serialization/server',
          export: 'rscSerializationAdapter',
          isFactory: true,
        },
      },
    ],
    rsc: {
      loadCssExpression: 'import.meta.rspackRsc.loadCss()',
      providerDirective: 'use server-entry',
    },
  }
}
