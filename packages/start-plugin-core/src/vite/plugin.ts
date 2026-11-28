import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRouterPluginContext } from '@tanstack/router-plugin/context'
import {
  applyResolvedBaseAndOutput,
  applyResolvedRouterBasepath,
  createStartConfigContext,
} from '../config-context'
import { START_ENVIRONMENT_NAMES } from '../constants'
import { isVitestRun } from '../test-mode'
import {
  createServerFnBasePath,
  normalizePublicBase,
  shouldRewriteDevBasepath,
} from '../planning'
import { startCompilerPlugin } from './compiler-plugin'
import { loadEnvPlugin } from './load-env-plugin/plugin'
import {
  buildStartViteEnvironments,
  createViteConfigPlan,
  createViteDefineConfig,
  createViteResolvedEntryAliases,
  createViteTestConfigPlan,
} from './planning'
import { devServerPlugin } from './dev-server-plugin/plugin'
import { previewServerPlugin } from './preview-server-plugin/plugin'
import {
  createDevBaseRewritePlugin,
  createDevClientEntryPlugin,
  createPostBuildPlugin,
} from './plugins'
import { parseStartConfig } from './schema'
import { startManifestPlugin } from './start-manifest-plugin/plugin'
import { tanStackStartRouter } from './start-router-plugin/plugin'
import {
  getClientOutputDirectory,
  getServerOutputDirectory,
} from './output-directory'
import { postServerBuild } from './post-server-build'
import { serializationAdaptersPlugin } from './serialization-adapters-plugin'
import { ViteCompilerState } from './compiler-state'
import { crawlStartPackages } from './crawl'
import { excludeFromTestRuns, testRunRouterEntryPlugin } from './test-run'
import type { ViteStartEnvironment } from './compiler-state'
import type {
  TanStackStartVitePluginCoreOptions,
  ViteRscForwardSsrResolverStrategy,
} from './types'
import type { TanStackStartViteInputConfig } from './schema'
import type { PluginOption } from 'vite'

export function tanStackStartVite(
  corePluginOpts: TanStackStartVitePluginCoreOptions,
  startPluginOpts: TanStackStartViteInputConfig | undefined,
): Array<PluginOption> {
  const normalizedStartPluginOpts = startPluginOpts ?? {}

  // Whether Vitest resolves this config to run tests. The plugins below then
  // compile code as in the app, but none of them serves or builds the app,
  // and a project without a router entry or without routes is fine.
  let testRun = false
  const isTestRun = () => testRun

  const configContext = createStartConfigContext({
    corePluginOpts,
    startPluginOpts: normalizedStartPluginOpts,
    parseConfig: parseStartConfig,
    isTestRun,
  })
  const { getConfig, resolvedStartConfig } = configContext
  // the generator's registry, read by the compiler's router planner
  const routerPluginContext = createRouterPluginContext()
  const serverFnProviderEnv = corePluginOpts.providerEnvironmentName

  // When the router basepath and vite base are misaligned during dev,
  // we install a URL rewrite middleware instead of erroring.
  let needsDevBaseRewrite = false

  const environments: Array<ViteStartEnvironment> = [
    { name: START_ENVIRONMENT_NAMES.client, type: 'client' },
    {
      name: START_ENVIRONMENT_NAMES.server,
      type: 'server',
      getServerFnById:
        corePluginOpts.ssrResolverStrategy.type === 'vite-rsc-forward'
          ? createViteRscForwarder(corePluginOpts.ssrResolverStrategy)
          : undefined,
    },
  ]
  if (
    serverFnProviderEnv !== START_ENVIRONMENT_NAMES.server &&
    !environments.find((e) => e.name === serverFnProviderEnv)
  ) {
    environments.push({
      name: serverFnProviderEnv,
      type: 'server',
      // (RSC: the provider renders the server components, SSR their client
      // references)
      ...(corePluginOpts.rsc && {
        clientReferencesInto: START_ENVIRONMENT_NAMES.server,
      }),
    })
  }
  // the compiler's state of each run (its sessions), shared with the start
  // manifest: the client build the server embeds
  const compiler = new ViteCompilerState({
    framework: corePluginOpts.framework,
    environments,
    generateFunctionId: normalizedStartPluginOpts.serverFns?.generateFunctionId,
    rsc: corePluginOpts.rsc,
    providerEnvName: serverFnProviderEnv,
    getConfig,
    routerPluginContext,
    resolveEntries: () => configContext.resolveEntries(),
  })
  return [
    {
      name: 'tanstack-start-core:config',
      enforce: 'pre',
      async config(viteConfig, env) {
        const { command } = env
        testRun = isVitestRun(env)
        const publicBase = normalizePublicBase(viteConfig.base)
        applyResolvedBaseAndOutput({
          resolvedStartConfig,
          root: viteConfig.root || process.cwd(),
          publicBase,
          clientOutputDirectory: getClientOutputDirectory(viteConfig),
          serverOutputDirectory: getServerOutputDirectory(viteConfig),
        })
        const { startConfig } = getConfig()
        const routerBasepath = applyResolvedRouterBasepath({
          resolvedStartConfig,
          startConfig,
        })

        if (
          shouldRewriteDevBasepath({
            command,
            middlewareMode: Boolean(viteConfig.server?.middlewareMode),
            routerBasepath,
            publicBase: resolvedStartConfig.basePaths.publicBase,
          })
        ) {
          // The router basepath and vite base are misaligned.
          // Instead of erroring, we install a dev-server middleware that
          // rewrites incoming request URLs to prepend the vite base prefix.
          // This allows users to have e.g. base: '/_ui/' for asset URLs
          // while keeping router basepath at '/' for page navigation.
          needsDevBaseRewrite = true
        }

        const TSS_SERVER_FN_BASE = createServerFnBasePath({
          routerBasepath,
          serverFnBase: startConfig.serverFns.base,
        })
        // the packages that declare Start, which the server bundles
        // (`ssr.noExternal`) and the optimizer leaves to Vite: the compiler
        // must transform their Start APIs (`crawlStartPackages`). Per config
        // resolution: a manifest edit or an install needs a restart.
        const startPackages = await crawlStartPackages(
          // (the configured root, which can be relative: resolved as Vite does,
          // then physical, as Vite resolves the app's imports from there)
          realpathSync(
            viteConfig.root ? resolve(viteConfig.root) : process.cwd(),
          ),
          corePluginOpts.framework,
          { preserveSymlinks: viteConfig.resolve?.preserveSymlinks === true },
        )
        compiler.startPackageRoots = startPackages.roots

        const define = createViteDefineConfig({
          command,
          mode: viteConfig.mode,
          serverFnBase: TSS_SERVER_FN_BASE,
          routerBasepath,
          spaEnabled: startConfig.spa?.enabled,
          // The dev server that serves these styles does not exist in a test run.
          devSsrStylesEnabled: !testRun && startConfig.dev.ssrStyles.enabled,
          devSsrStylesBasepath:
            startConfig.dev.ssrStyles.basepath ??
            resolvedStartConfig.basePaths.publicBase,
          inlineCssEnabled:
            command === 'build' && startConfig.server.build.inlineCss.enabled,
          staticNodeEnv: startConfig.server.build.staticNodeEnv,
          disableCsrfMiddlewareWarning:
            startConfig.serverFns.disableCsrfMiddlewareWarning,
        })

        if (testRun) {
          const testConfigPlan = createViteTestConfigPlan({
            framework: corePluginOpts.framework,
            entryPaths: configContext.resolveEntries().entryPaths,
            optimizeDepsExclude: startPackages.names,
            noExternal: startPackages.names,
          })

          return {
            environments: testConfigPlan.environments,
            resolve: testConfigPlan.resolve,
            define,
          }
        }

        const entryAliases = createViteResolvedEntryAliases({
          entryPaths: configContext.resolveEntries().entryPaths,
        })

        const viteConfigPlan = createViteConfigPlan({
          viteConfig,
          command,
          framework: corePluginOpts.framework,
          entryAliases,
          clientOutputDirectory: resolvedStartConfig.outputDirectories.client,
          serverOutputDirectory: resolvedStartConfig.outputDirectories.server,
          serverFnProviderEnv,
          optimizeDepsExclude: startPackages.names,
          noExternal: startPackages.names,
        })

        return {
          // see https://vite.dev/config/shared-options.html#apptype
          // this will prevent vite from injecting middlewares that we don't want
          appType: viteConfig.appType ?? 'custom',
          environments: viteConfigPlan.environments,
          resolve: viteConfigPlan.resolve,
          define,
          builder: {
            sharedPlugins: true,
            async buildApp(builder) {
              await buildStartViteEnvironments({
                builder,
                providerEnvironmentName: serverFnProviderEnv,
                followWatcher: (environment, watcher) =>
                  compiler.followWatcher(environment, watcher),
              })
            },
          },
        }
      },
      configResolved(config) {
        // Both plugins are `pre`, so the app's order decides: listed first,
        // vite-plugin-solid's dev transform wraps every component for its
        // hot updates before Start's compiler reads the route module, and
        // the dev client keeps route components out of the split the server
        // makes (a hydration mismatch). React's and Vue's plugins transform
        // after Start's in either order.
        if (corePluginOpts.framework !== 'solid') {
          return
        }
        const solidIndex = config.plugins.findIndex((p) => p.name === 'solid')
        const startIndex = config.plugins.findIndex(
          (p) => p.name === 'tanstack-start-core:config',
        )
        if (solidIndex !== -1 && solidIndex < startIndex) {
          throw new Error(
            `[tanstack-start] Plugin order error: 'vite-plugin-solid' is placed before '@tanstack/solid-start'.\n\n` +
              `The TanStack Start plugin must come BEFORE vite-plugin-solid.\n\n` +
              `Please update your Vite config:\n\n` +
              `  plugins: [\n` +
              `    tanstackStart(),\n` +
              `    solid({ ssr: true }),\n` +
              `  ]\n`,
          )
        }
      },
    },
    createPostBuildPlugin({
      getConfig,
      postServerBuild,
    }),
    // The compiler: one compile per (environment, module) running Start's
    // environment separation, server functions, <Hydrate>, RSC CSS, the
    // router's splitting and HMR, and import protection
    startCompilerPlugin(compiler),
    tanStackStartRouter(
      normalizedStartPluginOpts,
      getConfig,
      corePluginOpts,
      routerPluginContext,
      isTestRun,
    ),
    loadEnvPlugin(),
    testRunRouterEntryPlugin(),
    createDevClientEntryPlugin({
      framework: corePluginOpts.framework,
      getClientEntry: () => configContext.resolveEntries().entryPaths.client,
    }),
    startManifestPlugin({
      getConfig,
      // the client build of each run, which the server embeds
      clientBuilds: compiler,
    }),
    // When the vite base and router basepath are misaligned (e.g. base: '/_ui/', basepath: '/'),
    // install a middleware that rewrites incoming request URLs to prepend the vite base prefix.
    // This allows Vite's internal base middleware to accept the requests, then strips the prefix
    // before passing to the SSR handler.
    // Registered BEFORE devServerPlugin so this middleware is added to the Connect stack first,
    // ensuring all subsequent middlewares (CSS, SSR, etc.) see the rewritten URL.
    excludeFromTestRuns([
      createDevBaseRewritePlugin({
        shouldRewriteDevBase: () => needsDevBaseRewrite,
        resolvedStartConfig,
      }),
      devServerPlugin({
        getConfig,
        devSsrStylesEnabled:
          normalizedStartPluginOpts.dev?.ssrStyles?.enabled ?? true,
        installDevServerMiddleware:
          normalizedStartPluginOpts.vite?.installDevServerMiddleware,
      }),
    ]),
    previewServerPlugin(),
    ...(corePluginOpts.serializationAdapters?.length
      ? [
          serializationAdaptersPlugin({
            adapters: corePluginOpts.serializationAdapters,
          }),
        ]
      : []),
  ]
}

function createViteRscForwarder(strategy: ViteRscForwardSsrResolverStrategy) {
  return `export async function getServerFnById(id, access) {
  const m = await import.meta.viteRsc.loadModule(${JSON.stringify(strategy.sourceEnvironmentName)}, ${JSON.stringify(strategy.sourceEntry)})
  return m[${JSON.stringify(strategy.exportName)}](id, access)
}`
}
