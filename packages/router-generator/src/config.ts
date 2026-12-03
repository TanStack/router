import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { z } from 'zod'
import { virtualRootRouteSchema } from './filesystem/virtual/config'
import type { GeneratorPlugin } from './plugin/types'

const tokenJsonRegexSchema = z.object({
  regex: z.string(),
  flags: z.string().optional(),
})

const tokenMatcherSchema = z.union([
  z.string(),
  z.instanceof(RegExp),
  tokenJsonRegexSchema,
])

export type TokenMatcher = z.infer<typeof tokenMatcherSchema>

export const baseConfigSchema = z.object({
  target: z.enum(['react', 'solid', 'vue']).optional().default('react'),
  virtualRouteConfig: virtualRootRouteSchema.or(z.string()).optional(),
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
  enableRouteTreeFormatting: z.boolean().optional().default(false),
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

export type Config = z.infer<typeof configSchema>

type ResolveParams = {
  configDirectory: string
}

export function resolveConfigPath({ configDirectory }: ResolveParams) {
  return path.resolve(configDirectory, 'tsr.config.json')
}

export function getConfig(
  inlineConfig: Partial<Config> = {},
  configDirectory?: string,
  /** Options under those of the file and the inline ones. */
  defaults: Partial<Config> = {},
): Config {
  if (configDirectory === undefined) {
    configDirectory = process.cwd()
  }
  const configFilePathJson = resolveConfigPath({ configDirectory })
  const exists = existsSync(configFilePathJson)

  // the inline options, over those of the file when there is one, over
  // `defaults` (parsed once, so a file's value is not overwritten by an
  // inline default); an inline `undefined` is the option left out
  const inline = Object.fromEntries(
    Object.entries<unknown>(inlineConfig).filter(
      ([, value]) => value !== undefined,
    ),
  )
  let raw: Record<string, unknown> = { ...defaults, ...inline }
  if (exists) {
    // (the file allows the JSON regex-object form)
    // (a file that cannot be read fails with its read error)
    const text = readFileSync(configFilePathJson, 'utf-8')
    let fileConfigRaw: unknown
    try {
      fileConfigRaw = JSON.parse(text)
    } catch (error) {
      throw new Error(
        `[tanstack-router] ${configFilePathJson} is not valid JSON: ${(error as Error).message}`,
      )
    }
    if (
      typeof fileConfigRaw !== 'object' ||
      fileConfigRaw === null ||
      Array.isArray(fileConfigRaw)
    ) {
      throw new Error(
        `[tanstack-router] ${configFilePathJson} must hold an object of options.`,
      )
    }
    raw = { ...defaults, ...fileConfigRaw, ...inline }
  }
  const parsed = configSchema.safeParse(raw)
  if (!parsed.success) {
    throw configError(
      parsed.error.issues,
      exists
        ? `router generator options (the inline options and ${configFilePathJson})`
        : 'router generator options',
    )
  }
  const config = parsed.data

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

/**
 * The options' problems as one error naming each option
 * (`quoteStyle: Invalid option: expected one of "single"|"double"`), its
 * message as its stack: a user error, not ours. `subject`: the options
 * (`router plugin options`).
 */
export function configError(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
  subject: string,
): Error {
  const lines = issues.map((issue) => {
    const at = issue.path.map(String).join('.')
    return `  ${at === '' ? '' : `${at}: `}${issue.message}`
  })
  const error = new Error(
    `[tanstack-router] Invalid ${subject}:\n${lines.join('\n')}`,
  )
  error.stack = error.message
  return error
}

function validateConfig(config: Config): void {
  if (typeof config.experimental?.enableCodeSplitting !== 'undefined') {
    throw new Error(
      '[tanstack-router] The "experimental.enableCodeSplitting" flag has been made stable and is now "autoCodeSplitting". Please update your configuration file to use "autoCodeSplitting" instead of "experimental.enableCodeSplitting".',
    )
  }

  // Check that indexToken and routeToken are not identical
  // Works for strings, RegExp, and JSON regex objects
  if (areTokensEqual(config.indexToken, config.routeToken)) {
    throw new Error(
      `[tanstack-router] The "indexToken" and "routeToken" options must be different.`,
    )
  }

  if (
    config.routeFileIgnorePrefix &&
    config.routeFileIgnorePrefix.trim() === '_'
  ) {
    throw new Error(
      `[tanstack-router] The "routeFileIgnorePrefix" cannot be an underscore ("_"). This is a reserved character used to denote a pathless route. Please use a different prefix.`,
    )
  }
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
