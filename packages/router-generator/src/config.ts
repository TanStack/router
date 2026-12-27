import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { z } from 'zod'
import { virtualRootRouteSchema } from './filesystem/virtual/config'
import type { GeneratorPlugin } from './plugin/types'
import type { VirtualRootRoute } from '@tanstack/virtual-file-routes'

const tokenJsonRegexSchema = z.object({
  regex: z.string(),
  flags: z.string().optional(),
})

const tokenMatcherSchema = z.union([
  z.string(),
  z.instanceof(RegExp),
  tokenJsonRegexSchema,
])

export type TokenMatcherJson = string | z.infer<typeof tokenJsonRegexSchema>

export type TokenMatcher = z.infer<typeof tokenMatcherSchema>

/**
 * Packages that build on our config schema publish declarations that name this
 * type. It is declared here, so that they name it through this package, and not
 * through `@tanstack/virtual-file-routes`, which they do not depend on.
 */
export interface VirtualRouteConfig extends VirtualRootRoute {}

const virtualRouteConfigSchema: z.ZodType<VirtualRouteConfig> =
  virtualRootRouteSchema

export const baseConfigSchema = z.object({
  target: z.enum(['react', 'solid', 'vue']).optional().default('react'),
  virtualRouteConfig: virtualRouteConfigSchema.or(z.string()).optional(),
  routeFilePrefix: z.string().optional(),
  routeFileIgnorePrefix: z.string().optional().default('-'),
  routeFileIgnorePattern: z.string().optional(),
  routesDirectory: z.string().optional().default('./src/routes'),
  quoteStyle: z.enum(['single', 'double']).optional().default('single'),
  semicolons: z.boolean().optional().default(false),
  disableLogging: z.boolean().optional().default(false),
  routeTreeFileHeader: z
    .array(z.string())
    .optional()
    .default([
      '/* eslint-disable */',
      '// @ts-nocheck',
      '// noinspection JSUnusedGlobalSymbols',
    ]),
  indexToken: tokenMatcherSchema.optional().default('index'),
  routeToken: tokenMatcherSchema.optional().default('route'),
  pathParamsAllowedCharacters: z
    .array(z.enum([';', ':', '@', '&', '=', '+', '$', ',']))
    .optional(),
})

export type BaseConfig = z.infer<typeof baseConfigSchema>

export const configSchema = baseConfigSchema.extend({
  generatedRouteTree: z.string().optional().default('./src/routeTree.gen.ts'),
  disableTypes: z.boolean().optional().default(false),
  addExtensions: z
    .union([z.boolean(), z.string()])
    .optional()
    .default(false)
    .transform((v) =>
      typeof v === 'string' ? (v.startsWith('.') ? v : `.${v}`) : v,
    ),
  enableRouteTreeFormatting: z.boolean().optional().default(true),
  routeTreeFileFooter: z
    .union([
      z.array(z.string()).optional().default([]),
      z.custom<() => Array<string>>((value) => typeof value === 'function'),
    ])
    .optional(),
  autoCodeSplitting: z.boolean().optional(),
  customScaffolding: z
    .object({
      routeTemplate: z.string().optional(),
      lazyRouteTemplate: z.string().optional(),
    })
    .optional(),
  experimental: z
    .object({
      // TODO: This has been made stable and is now "autoCodeSplitting". Remove in next major version.
      enableCodeSplitting: z.boolean().optional(),
    })
    .optional(),
  plugins: z.array(z.custom<GeneratorPlugin>()).optional(),
  tmpDir: z.string().optional().default(''),
  importRoutesUsingAbsolutePaths: z.boolean().optional().default(false),
})

type SchemaInput = z.input<typeof configSchema>

/**
 * Options accepted before the route generator applies defaults.
 * @see https://tanstack.com/router/latest/docs/api/file-based-routing
 */
export type ConfigInput = {
  /**
   * Framework to generate routes for.
   * @default 'react'
   */
  target?: SchemaInput['target']
  /** Virtual file routes configuration or path to a configuration file. */
  virtualRouteConfig?: SchemaInput['virtualRouteConfig']
  /** Only include route files with this prefix. */
  routeFilePrefix?: SchemaInput['routeFilePrefix']
  /**
   * Ignore route files with this prefix.
   * @default '-'
   */
  routeFileIgnorePrefix?: SchemaInput['routeFileIgnorePrefix']
  /** Ignore route files whose names match this regular expression pattern. */
  routeFileIgnorePattern?: SchemaInput['routeFileIgnorePattern']
  /**
   * Directory containing route files.
   * @default './src/routes'
   */
  routesDirectory?: SchemaInput['routesDirectory']
  /**
   * Quote style in the generated route tree.
   * @default 'single'
   */
  quoteStyle?: SchemaInput['quoteStyle']
  /**
   * Include semicolons in the generated route tree.
   * @default false
   */
  semicolons?: SchemaInput['semicolons']
  /**
   * Suppress route generator logs.
   * @default false
   */
  disableLogging?: SchemaInput['disableLogging']
  /**
   * Lines prepended to the generated route tree.
   * @default ['/* eslint-disable *\/', '// @ts-nocheck', '// noinspection JSUnusedGlobalSymbols']
   */
  routeTreeFileHeader?: SchemaInput['routeTreeFileHeader']
  /**
   * Token that identifies index route files.
   * @default 'index'
   */
  indexToken?: SchemaInput['indexToken']
  /**
   * Token that identifies layout route files.
   * @default 'route'
   */
  routeToken?: SchemaInput['routeToken']
  /** Characters to leave unescaped in path parameters. */
  pathParamsAllowedCharacters?: SchemaInput['pathParamsAllowedCharacters']
  /**
   * Output file for the generated route tree.
   * @default './src/routeTree.gen.ts'
   */
  generatedRouteTree?: SchemaInput['generatedRouteTree']
  /**
   * Generate JavaScript without route types.
   * @default false
   */
  disableTypes?: SchemaInput['disableTypes']
  /**
   * Include file extensions in generated imports, or use the given extension.
   * @default false
   */
  addExtensions?: SchemaInput['addExtensions']
  /**
   * Format the generated route tree.
   * @default true
   */
  enableRouteTreeFormatting?: SchemaInput['enableRouteTreeFormatting']
  /**
   * Lines or a function returning lines appended to the generated route tree.
   * @default []
   */
  routeTreeFileFooter?: SchemaInput['routeTreeFileFooter']
  /** Enable automatic route code splitting in supported bundler plugins. Disabled when omitted. */
  autoCodeSplitting?: SchemaInput['autoCodeSplitting']
  /** Templates used when scaffolding route and lazy route modules. */
  customScaffolding?: SchemaInput['customScaffolding']
  /** @deprecated Use `autoCodeSplitting` instead of `experimental.enableCodeSplitting`. */
  experimental?: SchemaInput['experimental']
  /** Plugins that extend route generation. */
  plugins?: SchemaInput['plugins']
  /**
   * Directory for generator temporary files. Falls back to `TSR_TMP_DIR`.
   * @default '.tanstack/tmp'
   */
  tmpDir?: SchemaInput['tmpDir']
  /**
   * Use absolute paths in generated route imports.
   * @default false
   */
  importRoutesUsingAbsolutePaths?: SchemaInput['importRoutesUsingAbsolutePaths']
}

/** Configuration after schema validation and default values. */
export type ConfigOutput = z.output<typeof configSchema>
export type Config = ConfigOutput

type ResolveParams = {
  configDirectory: string
}

export function resolveConfigPath({ configDirectory }: ResolveParams) {
  return path.resolve(configDirectory, 'tsr.config.json')
}

export function getConfig(
  inlineConfig: ConfigInput = {},
  configDirectory?: string,
): Config {
  if (configDirectory === undefined) {
    configDirectory = process.cwd()
  }
  const configFilePathJson = resolveConfigPath({ configDirectory })
  const exists = existsSync(configFilePathJson)

  let config: Config

  if (exists) {
    // Parse file config (allows JSON regex-object form)
    const fileConfigRaw: unknown = JSON.parse(
      readFileSync(configFilePathJson, 'utf-8'),
    )

    // Merge raw configs (inline overrides file), then parse once to apply defaults
    // This ensures file config values aren't overwritten by inline defaults
    const merged = {
      ...(typeof fileConfigRaw === 'object' ? fileConfigRaw : undefined),
      ...inlineConfig,
    }
    config = configSchema.parse(merged)
  } else {
    config = configSchema.parse(inlineConfig)
  }

  // If typescript is disabled, make sure the generated route tree is a .js file
  if (config.disableTypes) {
    config.generatedRouteTree = config.generatedRouteTree.replace(
      /\.(ts|tsx)$/,
      '.js',
    )
  }

  // if a configDirectory is used, paths should be relative to that directory
  if (configDirectory) {
    // if absolute configDirectory is provided, use it as the root
    if (path.isAbsolute(configDirectory)) {
      config.routesDirectory = path.resolve(
        configDirectory,
        config.routesDirectory,
      )
      config.generatedRouteTree = path.resolve(
        configDirectory,
        config.generatedRouteTree,
      )
    } else {
      config.routesDirectory = path.resolve(
        process.cwd(),
        configDirectory,
        config.routesDirectory,
      )
      config.generatedRouteTree = path.resolve(
        process.cwd(),
        configDirectory,
        config.generatedRouteTree,
      )
    }
  }

  const resolveTmpDir = (dir: string | Array<string>) => {
    if (Array.isArray(dir)) {
      dir = path.join(...dir)
    }
    if (!path.isAbsolute(dir)) {
      dir = path.resolve(process.cwd(), dir)
    }
    return dir
  }

  if (config.tmpDir) {
    config.tmpDir = resolveTmpDir(config.tmpDir)
  } else if (process.env.TSR_TMP_DIR) {
    config.tmpDir = resolveTmpDir(process.env.TSR_TMP_DIR)
  } else {
    config.tmpDir = resolveTmpDir(['.tanstack', 'tmp'])
  }

  validateConfig(config)
  return config
}

function validateConfig(config: Config) {
  if (typeof config.experimental?.enableCodeSplitting !== 'undefined') {
    const message = `
------
⚠️ ⚠️ ⚠️
ERROR: The "experimental.enableCodeSplitting" flag has been made stable and is now "autoCodeSplitting". Please update your configuration file to use "autoCodeSplitting" instead of "experimental.enableCodeSplitting".
------
`
    console.error(message)
    throw new Error(message)
  }

  // Check that indexToken and routeToken are not identical
  // Works for strings, RegExp, and JSON regex objects
  if (areTokensEqual(config.indexToken, config.routeToken)) {
    throw new Error(
      `The "indexToken" and "routeToken" options must be different.`,
    )
  }

  if (
    config.routeFileIgnorePrefix &&
    config.routeFileIgnorePrefix.trim() === '_'
  ) {
    throw new Error(
      `The "routeFileIgnorePrefix" cannot be an underscore ("_"). This is a reserved character used to denote a pathless route. Please use a different prefix.`,
    )
  }

  return config
}

/**
 * Compares two token matchers for equality.
 * Handles strings, RegExp instances, and JSON regex objects.
 */
function areTokensEqual(a: TokenMatcher, b: TokenMatcher): boolean {
  // Both strings
  if (typeof a === 'string' && typeof b === 'string') {
    return a === b
  }

  // Both RegExp instances
  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags
  }

  // Both JSON regex objects
  if (
    typeof a === 'object' &&
    'regex' in a &&
    typeof b === 'object' &&
    'regex' in b
  ) {
    return a.regex === b.regex && (a.flags ?? '') === (b.flags ?? '')
  }

  // Mixed types - not equal
  return false
}
