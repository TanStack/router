import { joinPaths } from '@tanstack/router-core/tooling'
import { resolve } from 'pathe'
import { resolveEntry } from './resolve-entries'
import type { TanStackStartOutputConfig } from './schema'
import type {
  NormalizedBasePaths,
  NormalizedOutputDirectories,
  TanStackStartCoreOptions,
} from './types'

export interface ResolvedStartEntryPlan {
  srcDirectory: string
  startFilePath: string | undefined
  routerFilePath: string
  entryPaths: {
    client: string
    server: string
    start: string
    router: string
  }
}

export function normalizePublicBase(base: string | undefined): string {
  const resolvedBase = base ?? '/'

  if (URL.canParse(resolvedBase)) {
    return resolvedBase
  }

  return joinPaths(['/', resolvedBase, '/'])
}

export function deriveRouterBasepath(opts: {
  configuredBasepath: string | undefined
  publicBase: string
}): string {
  if (opts.configuredBasepath !== undefined) {
    return opts.configuredBasepath
  }

  if (URL.canParse(opts.publicBase)) {
    return '/'
  }

  return opts.publicBase.replace(/^\/|\/$/g, '')
}

export function shouldRewriteDevBasepath(opts: {
  command: 'serve' | 'build'
  middlewareMode: boolean | undefined
  routerBasepath: string
  publicBase: string
}): boolean {
  if (opts.command !== 'serve' || opts.middlewareMode) {
    return false
  }

  return !joinPaths(['/', opts.routerBasepath, '/']).startsWith(
    joinPaths(['/', opts.publicBase, '/']),
  )
}

export function createNormalizedBasePaths(opts: {
  publicBase: string
}): NormalizedBasePaths {
  return {
    publicBase: opts.publicBase,
    assetBase: {
      dev: opts.publicBase,
      build: opts.publicBase,
    },
  }
}

export function createNormalizedOutputDirectories(opts: {
  client: string
  server: string
}): NormalizedOutputDirectories {
  return {
    client: opts.client,
    server: opts.server,
  }
}

export function createServerFnBasePath(opts: {
  routerBasepath: string
  serverFnBase: string
}): string {
  return joinPaths(['/', opts.routerBasepath, opts.serverFnBase, '/'])
}

export function resolveStartEntryPlan(opts: {
  root: string
  startConfig: TanStackStartOutputConfig
  defaultEntryPaths: TanStackStartCoreOptions['defaultEntryPaths']
  /**
   * A project whose code runs under a test runner may be a package that only
   * uses Start's compile-time APIs. Its router entry is then an empty string.
   */
  routerEntryOptional?: boolean
}): ResolvedStartEntryPlan {
  const srcDirectory = resolve(opts.root, opts.startConfig.srcDirectory)

  const startFilePath = resolveEntry({
    type: 'start entry',
    configuredEntry: opts.startConfig.start.entry,
    defaultEntry: 'start',
    resolvedSrcDirectory: srcDirectory,
    required: false,
  })

  const routerFilePath =
    resolveEntry({
      type: 'router entry',
      configuredEntry: opts.startConfig.router.entry,
      defaultEntry: 'router',
      resolvedSrcDirectory: srcDirectory,
      // (a configured entry has to exist: a typo in the config is not a
      // project without a router)
      required: !opts.routerEntryOptional || !!opts.startConfig.router.entry,
    }) ?? ''

  const clientEntryPath = resolveEntry({
    type: 'client entry',
    configuredEntry: opts.startConfig.client.entry,
    defaultEntry: 'client',
    resolvedSrcDirectory: srcDirectory,
    required: false,
  })

  const serverEntryPath = resolveEntry({
    type: 'server entry',
    configuredEntry: opts.startConfig.server.entry,
    defaultEntry: 'server',
    resolvedSrcDirectory: srcDirectory,
    required: false,
  })

  return {
    srcDirectory,
    startFilePath,
    routerFilePath,
    entryPaths: {
      client: clientEntryPath ?? opts.defaultEntryPaths.client,
      server: serverEntryPath ?? opts.defaultEntryPaths.server,
      start: startFilePath ?? opts.defaultEntryPaths.start,
      router: routerFilePath,
    },
  }
}

/**
 * The `TSS_*` flags Start's runtime reads, each under `process.env` and
 * `import.meta.env`. In dev, SPA mode answers the shell (`TSS_SHELL`); a
 * build leaves it to the prerendered shell (#8543).
 */
export function createStartDefines(opts: {
  dev: boolean
  spaEnabled: boolean | undefined
  serverFnBase: string
  routerBasepath: string
  devSsrStylesEnabled: boolean
  devSsrStylesBasepath: string
  inlineCssEnabled: boolean
  disableCsrfMiddlewareWarning: boolean
}): Record<string, string> {
  const flags = {
    TSS_SERVER_FN_BASE: opts.serverFnBase,
    TSS_ROUTER_BASEPATH: opts.routerBasepath,
    ...(opts.dev ? { TSS_SHELL: String(!!opts.spaEnabled) } : {}),
    TSS_DEV_SERVER: String(opts.dev),
    TSS_DEV_SSR_STYLES_ENABLED: String(opts.devSsrStylesEnabled),
    TSS_DEV_SSR_STYLES_BASEPATH: opts.devSsrStylesBasepath,
    TSS_INLINE_CSS_ENABLED: String(opts.inlineCssEnabled),
    TSS_DISABLE_CSRF_MIDDLEWARE_WARNING: String(
      opts.disableCsrfMiddlewareWarning,
    ),
  }
  const define: Record<string, string> = {}
  for (const [key, value] of Object.entries(flags)) {
    define[`process.env.${key}`] = define[`import.meta.env.${key}`] =
      JSON.stringify(value)
  }
  return define
}
