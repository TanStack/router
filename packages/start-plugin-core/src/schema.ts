import path from 'node:path'
import { z } from 'zod'
import { configSchema, getConfig } from '@tanstack/router-plugin'
import type { CompileStartFrameworkOptions } from './types'
import type { AllowImportInfo, ViolationInfo } from './import-protection/trace'

const tsrConfig = configSchema
  .omit({ autoCodeSplitting: true, target: true })
  .partial()

// --- Import Protection Schema ---

const patternSchema = z.union([z.string(), z.instanceof(RegExp)])

const importProtectionBehaviorSchema = z.enum(['error', 'mock'])

const importProtectionEnvRulesSchema = z.object({
  specifiers: z.array(patternSchema).optional(),
  files: z.array(patternSchema).optional(),
  excludeFiles: z.array(patternSchema).optional(),
})

const importProtectionOptionsSchema = z
  .object({
    enabled: z.boolean().optional(),
    behavior: z
      .union([
        importProtectionBehaviorSchema,
        z.object({
          dev: importProtectionBehaviorSchema.optional(),
          build: importProtectionBehaviorSchema.optional(),
        }),
      ])
      .optional(),
    /**
     * In `behavior: 'mock'`, control whether mocked imports emit a runtime
     * console diagnostic when accessed.
     *
     * - 'error': console.error(new Error(...)) (default)
     * - 'warn': console.warn(new Error(...))
     * - 'off': disable runtime diagnostics
     */
    mockAccess: z.enum(['error', 'warn', 'off']).optional(),
    /**
     * Told about an import that stayed a violation: after the build for one
     * that survives tree-shaking, when it is compiled or loaded in dev.
     * Reports only: use `allowImport` to give an import the real module.
     */
    onViolation: z
      .custom<
        (violation: ViolationInfo) => void | Promise<void>
      >((value) => typeof value === 'function')
      .optional(),
    /**
     * Decides, in dev and in builds, before a mock is chosen, whether a
     * denied import gets the real module (`true`). `false` or nothing: the
     * normal outcome under `behavior`. Asked once per import for a build or
     * a dev session (a file's request of a specifier in an environment,
     * resolved to one file: two declarations of one specifier in a file, or
     * a static and a dynamic import of it, are one import, `importerLoc` the
     * first), including imports tree-shaking removes later, so it decides
     * and does not report; its answers must be stable. Only the imports
     * import protection reads are asked about: a pattern import or a text,
     * data or URL import of a denied file is never asked (list the file in
     * `excludeFiles` to ship it).
     */
    allowImport: z
      .custom<
        (violation: AllowImportInfo) => void | boolean | Promise<void | boolean>
      >((value) => typeof value === 'function')
      .optional(),
    include: z.array(patternSchema).optional(),
    exclude: z.array(patternSchema).optional(),
    client: importProtectionEnvRulesSchema.optional(),
    server: importProtectionEnvRulesSchema.optional(),
    ignoreImporters: z.array(patternSchema).optional(),
    maxTraceDepth: z.number().optional(),
    log: z.enum(['once', 'always']).optional(),
  })
  .optional()

export function parseStartConfig(
  opts: z.input<typeof tanstackStartOptionsSchema>,
  corePluginOpts: { framework: CompileStartFrameworkOptions },
  root: string,
) {
  const rawOptions = opts ?? {}
  const rawRouterOptions = rawOptions.router ?? {}
  const options = tanstackStartOptionsSchema.parse(opts)

  // (Start's paths are in `srcDirectory`)
  const inSrc = (file: string) => path.resolve(root, options.srcDirectory, file)
  const { routesDirectory, generatedRouteTree } = rawRouterOptions

  return {
    ...options,
    router: {
      ...options.router,
      // (the options as written, over tsr.config.json, over Start's paths)
      ...getConfig(
        {
          ...rawRouterOptions,
          ...(routesDirectory !== undefined && {
            routesDirectory: inSrc(routesDirectory),
          }),
          ...(generatedRouteTree !== undefined && {
            generatedRouteTree: inSrc(generatedRouteTree),
          }),
        },
        root,
        {
          routesDirectory: inSrc('routes'),
          generatedRouteTree: inSrc('routeTree.gen.ts'),
        },
      ),
      target: corePluginOpts.framework,
    },
  }
}

const pageSitemapOptionsSchema = z.object({
  exclude: z.boolean().optional(),
  priority: z.number().min(0).max(1).optional(),
  changefreq: z
    .enum(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'])
    .optional(),
  lastmod: z.union([z.string(), z.date()]).optional(),
  alternateRefs: z
    .array(
      z.object({
        href: z.string(),
        hreflang: z.string(),
      }),
    )
    .optional(),
  images: z
    .array(
      z.object({
        loc: z.string(),
        caption: z.string().optional(),
        title: z.string().optional(),
      }),
    )
    .optional(),
  news: z
    .object({
      publication: z.object({
        name: z.string(),
        language: z.string(),
      }),
      publicationDate: z.union([z.string(), z.date()]),
      title: z.string(),
    })
    .optional(),
})

export const pageBaseSchema = z.object({
  path: z.string(),
  sitemap: pageSitemapOptionsSchema.optional(),
  fromCrawl: z.boolean().optional(),
})

const pagePrerenderOptionsSchema = z.object({
  enabled: z.boolean().optional(),
  outputPath: z.string().optional(),
  autoSubfolderIndex: z.boolean().optional(),
  crawlLinks: z.boolean().optional(),
  retryCount: z.number().optional(),
  retryDelay: z.number().optional(),
  onSuccess: z
    .custom<
      (result: {
        page: z.infer<typeof pageBaseSchema>
        html: string
      }) => unknown
    >((value) => typeof value === 'function')
    .optional(),
  headers: z.record(z.string(), z.string()).optional(),
})

const spaSchema = z.object({
  enabled: z.boolean().optional().default(true),
  maskPath: z.string().optional().default('/'),
  prerender: pagePrerenderOptionsSchema
    .optional()
    .prefault({})
    .transform((opts) => ({
      outputPath: opts.outputPath ?? '/_shell',
      crawlLinks: false,
      retryCount: 0,
      ...opts,
      enabled: true,
    })),
})

const inlineCssSchema = z
  .union([
    z.boolean(),
    z.object({
      /**
       * Inline route CSS into the server-rendered HTML response.
       *
       * @experimental This option is experimental!
       */
      enabled: z.boolean().optional().default(true),
      /**
       * Emit build-time templates that allow `transformAssets` to rewrite
       * `url(...)` references inside inlined CSS at runtime.
       */
      transformAssets: z.boolean().optional().default(false),
    }),
  ])
  .optional()
  .default(false)
  .transform((value) => {
    if (typeof value === 'boolean') {
      return { enabled: value, transformAssets: false }
    }

    return value
  })

export type InlineCssInputOptions = z.input<typeof inlineCssSchema>

const pageSchema = pageBaseSchema.extend({
  prerender: pagePrerenderOptionsSchema.optional(),
})

export const tanstackStartOptionsObjectSchema = z.object({
  srcDirectory: z.string().optional().default('src'),
  start: z
    .object({
      entry: z.string().optional(),
    })
    .optional()
    .prefault({}),
  router: z
    .object({
      entry: z.string().optional(),
      basepath: z.string().optional(),
    })
    .and(tsrConfig.optional().prefault({}))
    .optional()
    .prefault({}),
  client: z
    .object({
      entry: z.string().optional(),
      base: z.string().optional().default('/_build'),
    })
    .optional()
    .prefault({}),
  server: z
    .object({
      entry: z.string().optional(),
      build: z
        .object({
          staticNodeEnv: z.boolean().optional().default(true),
          /**
           * Inline route CSS into the server-rendered HTML response.
           *
           * @experimental This option is experimental!
           */
          inlineCss: inlineCssSchema,
        })
        .optional()
        .prefault({}),
    })
    .optional()
    .prefault({}),
  serverFns: z
    .object({
      base: z.string().optional().default('/_serverFn'),
      disableCsrfMiddlewareWarning: z.boolean().optional().default(false),
      generateFunctionId: z
        .custom<
          (opts: {
            filename: string
            functionName: string
          }) => string | undefined
        >((value) => typeof value === 'function')
        .optional(),
    })
    .optional()
    .prefault({}),
  pages: z.array(pageSchema).optional().default([]),
  sitemap: z
    .object({
      enabled: z.boolean().optional().default(true),
      host: z.string().optional(),
      outputPath: z.string().optional().default('sitemap.xml'),
    })
    .optional(),
  prerender: z
    .object({
      enabled: z.boolean().optional(),
      concurrency: z.number().optional(),
      filter: z
        .custom<
          (page: z.infer<typeof pageSchema>) => unknown
        >((value) => typeof value === 'function')
        .optional(),
      failOnError: z.boolean().optional(),
      autoStaticPathsDiscovery: z.boolean().optional(),
      maxRedirects: z.number().min(0).optional(),
    })
    .and(pagePrerenderOptionsSchema.optional())
    .optional(),
  dev: z
    .object({
      ssrStyles: z
        .object({
          enabled: z.boolean().optional().default(true),
          basepath: z.string().optional(),
        })
        .optional()
        .prefault({}),
    })
    .optional()
    .prefault({}),
  spa: spaSchema.optional(),
  importProtection: importProtectionOptionsSchema,
})

export const tanstackStartOptionsSchema = tanstackStartOptionsObjectSchema
  .optional()
  .prefault({})

export type PageBase = z.infer<typeof pageBaseSchema>
export type Page = z.infer<typeof pageSchema>

type TanStackStartOptionsInput = NonNullable<
  z.input<typeof tanstackStartOptionsSchema>
>

export type TanStackStartInputConfig = TanStackStartOptionsInput
export type TanStackStartOutputConfig = ReturnType<typeof parseStartConfig>

export type ImportProtectionEnvRules = z.infer<
  typeof importProtectionEnvRulesSchema
>
export type ImportProtectionOptions = z.input<
  typeof importProtectionOptionsSchema
>
