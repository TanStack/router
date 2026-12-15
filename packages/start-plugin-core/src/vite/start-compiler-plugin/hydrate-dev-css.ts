import { tssHydrate } from '../../hydration-constants'
import { cleanId } from '../../start-compiler/utils'
import { escapeRegExp, resolveViteId } from '../../utils'
import {
  hasCssSideEffectFreeParam,
  isCssFile,
  resolveDevUrl,
} from '../dev-server-plugin/dev-styles'
import { mergeHotUpdateModules } from './hot-update'
import type { DevEnvironment, EnvironmentModuleNode, PluginOption } from 'vite'

export const HYDRATE_CSS_VIRTUAL_MODULE = 'virtual:tanstack-start-hydrate-css'
const RESOLVED_HYDRATE_CSS_VIRTUAL_MODULE = resolveViteId(
  HYDRATE_CSS_VIRTUAL_MODULE,
)
const HYDRATE_SPLIT_PATTERN = new RegExp(`[?&]${tssHydrate}=`)
const CSS_MODULE_URL_REGEX =
  /\.module\.(css|less|sass|scss|styl|stylus|pcss|postcss|sss)(?:$|\?)/

type HydrateCssOwner = {
  entries: Array<string>
  visitedFiles: Set<string>
}

export function getHydrateCssVirtualId(sourceId: string): string {
  return `${HYDRATE_CSS_VIRTUAL_MODULE}?s=${Buffer.from(sourceId, 'utf8').toString('base64url')}`
}

function decodeHydrateCssSourceId(id: string): string | undefined {
  const queryIndex = id.indexOf('?')
  if (queryIndex < 0) {
    return undefined
  }
  const encodedSource = new URLSearchParams(id.slice(queryIndex + 1)).get('s')
  if (!encodedSource) {
    return undefined
  }
  return Buffer.from(encodedSource, 'base64url').toString('utf8')
}

function extractImportsFromAst(ast: unknown): {
  staticImports: Array<string>
  hydrateSplitImports: Array<string>
} {
  const staticImports: Array<string> = []
  const hydrateSplitImports: Array<string> = []
  const seenStatic = new Set<string>()
  const seenHydrate = new Set<string>()
  const stack: Array<unknown> = [ast]

  while (stack.length > 0) {
    const current = stack.pop()
    if (!current || typeof current !== 'object') {
      continue
    }

    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i--) {
        stack.push(current[i])
      }
      continue
    }

    const node = current as Record<string, unknown>
    const nodeType = node.type

    if (
      nodeType === 'ImportDeclaration' ||
      nodeType === 'ExportNamedDeclaration' ||
      nodeType === 'ExportAllDeclaration'
    ) {
      const source = node.source as Record<string, unknown> | null | undefined
      if (
        source &&
        source.type === 'Literal' &&
        typeof source.value === 'string' &&
        !seenStatic.has(source.value)
      ) {
        seenStatic.add(source.value)
        staticImports.push(source.value)
      }
    } else if (nodeType === 'ImportExpression') {
      const source = node.source as Record<string, unknown> | null | undefined
      if (
        source &&
        source.type === 'Literal' &&
        typeof source.value === 'string' &&
        HYDRATE_SPLIT_PATTERN.test(source.value) &&
        !seenHydrate.has(source.value)
      ) {
        seenHydrate.add(source.value)
        hydrateSplitImports.push(source.value)
      }
    }

    const keys = Object.keys(node)
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i]!
      if (key === 'type' || key === 'start' || key === 'end' || key === 'loc') {
        continue
      }
      const value = node[key]
      if (value && typeof value === 'object') {
        stack.push(value)
      }
    }
  }

  return { staticImports, hydrateSplitImports }
}

function stripViteTimestamp(url: string): string {
  const queryIndex = url.indexOf('?')
  if (queryIndex < 0) {
    return url
  }
  const pathname = url.slice(0, queryIndex)
  const params = new URLSearchParams(url.slice(queryIndex + 1))
  if (!params.has('t')) {
    return url
  }
  params.delete('t')
  const nextQuery = params.toString()
  return nextQuery ? `${pathname}?${nextQuery}` : pathname
}

function normalizeClientImportUrl(rawUrl: string, base: string): string {
  let url = rawUrl
  if (base !== '/' && url.startsWith(base)) {
    url = `/${url.slice(base.length)}`
  }
  url = stripViteTimestamp(url)

  const queryIndex = url.indexOf('?')
  const rawPathname = queryIndex >= 0 ? url.slice(0, queryIndex) : url
  const rawQuery = queryIndex >= 0 ? url.slice(queryIndex) : ''
  try {
    return `${decodeURI(rawPathname)}${rawQuery}`
  } catch {
    return url
  }
}

function shouldCrawlClientModule(url: string): boolean {
  if (!url.startsWith('/')) {
    return false
  }
  if (
    url.includes('/node_modules/') ||
    url.startsWith('/@vite/') ||
    url.startsWith('/@id/') ||
    url.startsWith('/@react-refresh')
  ) {
    return false
  }
  return true
}

function toClientDevUrl(
  entry: string,
  rootDirectory: string,
  base: string,
): string {
  if (entry.startsWith('/@fs/') || (base !== '/' && entry.startsWith(base))) {
    return normalizeClientImportUrl(entry, base)
  }

  const normalizedRoot = rootDirectory.replace(/\\/g, '/')
  const normalizedEntry = entry.replace(/\\/g, '/')
  const isAbsoluteFsPath =
    normalizedEntry.startsWith(`${normalizedRoot}/`) ||
    /^[A-Za-z]:\//.test(normalizedEntry) ||
    (normalizedEntry.startsWith('/') &&
      normalizedRoot.startsWith('/') &&
      !normalizedEntry.startsWith('/src/') &&
      normalizedEntry.includes(normalizedRoot))

  if (isAbsoluteFsPath) {
    return resolveDevUrl(rootDirectory, entry)
  }

  if (entry.startsWith('/')) {
    const resolvedFromRoot = resolveDevUrl(rootDirectory, entry)
    if (resolvedFromRoot.startsWith('/@fs/')) {
      // Distinguish root-relative dev URLs (e.g. /src/...) from absolute FS paths
      // outside root (e.g. /Users/.../packages/ui/...).
      const cleanPath = cleanId(normalizedEntry)
      const rootTopSegment = normalizedRoot.split('/').filter(Boolean)[0]
      const entryTopSegment = cleanPath.split('/').filter(Boolean)[0]
      if (rootTopSegment && entryTopSegment === rootTopSegment) {
        return resolvedFromRoot
      }
    }
    return normalizeClientImportUrl(entry, base)
  }

  return normalizeClientImportUrl(entry, base)
}

export async function collectClientHydrateCss(opts: {
  environment: DevEnvironment
  rootDirectory: string
  base: string
  entries: ReadonlyArray<string>
  parse: (code: string) => unknown
}): Promise<{ cssUrls: Array<string>; visitedFiles: Set<string> }> {
  const { environment, rootDirectory, base, entries, parse } = opts
  const visitedUrls = new Set<string>()
  const visitedFiles = new Set<string>()
  const cssUrls: Array<string> = []
  const seenCssUrls = new Set<string>()

  async function visit(rawUrl: string): Promise<void> {
    const url = normalizeClientImportUrl(rawUrl, base)
    if (visitedUrls.has(url)) {
      return
    }
    visitedUrls.add(url)

    if (isCssFile(url)) {
      if (!hasCssSideEffectFreeParam(url) && !seenCssUrls.has(url)) {
        seenCssUrls.add(url)
        cssUrls.push(url)
      }
      return
    }

    if (!shouldCrawlClientModule(url)) {
      return
    }

    let node = await environment.moduleGraph.getModuleByUrl(url)
    let code = node?.transformResult?.code
    if (!code) {
      try {
        const transformed = await environment.transformRequest(url)
        code = transformed?.code
      } catch {
        return
      }
      node = await environment.moduleGraph.getModuleByUrl(url)
    }

    if (node?.file) {
      visitedFiles.add(cleanId(node.file))
    }

    if (!code) {
      return
    }

    let parsed: unknown
    try {
      parsed = parse(code)
    } catch {
      return
    }

    const { staticImports, hydrateSplitImports } = extractImportsFromAst(parsed)
    for (const depUrl of staticImports) {
      await visit(depUrl)
    }
    for (const depUrl of hydrateSplitImports) {
      await visit(depUrl)
    }
  }

  for (const entry of entries) {
    await visit(toClientDevUrl(entry, rootDirectory, base))
  }

  return { cssUrls, visitedFiles }
}

export function generateHydrateDevCssModule(
  cssUrls: ReadonlyArray<string>,
): string {
  if (cssUrls.length === 0) {
    return 'export {}\n'
  }

  const lines: Array<string> = []
  const cssModuleBindings: Array<{ url: string; ident: string }> = []

  for (const url of cssUrls) {
    if (CSS_MODULE_URL_REGEX.test(url)) {
      const ident = `__tsrHydrateCss${cssModuleBindings.length}`
      cssModuleBindings.push({ url, ident })
      lines.push(`import * as ${ident} from ${JSON.stringify(url)}`)
    } else {
      lines.push(`import ${JSON.stringify(url)}`)
    }
  }

  if (cssModuleBindings.length > 0) {
    const deps = cssModuleBindings.map(({ url }) => JSON.stringify(url))
    const prevEntries = cssModuleBindings.map(
      ({ ident }) => `JSON.stringify(${ident}.default)`,
    )
    lines.push(
      'if (import.meta.hot) {',
      `  const __tsrPrevCssModules = [${prevEntries.join(', ')}]`,
      `  import.meta.hot.accept([${deps.join(', ')}], (mods) => {`,
      '    for (let i = 0; i < mods.length; i++) {',
      '      const mod = mods[i]',
      '      if (mod && JSON.stringify(mod.default) !== __tsrPrevCssModules[i]) {',
      '        window.location.reload()',
      '        return',
      '      }',
      '    }',
      '  })',
      '}',
    )
  }

  return `${lines.join('\n')}\n`
}

export function createHydrateDevCssPlugins(opts: {
  isClientEnvironment: (envName: string) => boolean
  transformIdInclude: ReadonlyArray<RegExp>
}): Array<PluginOption> {
  let root = process.cwd()
  let base = '/'
  let bundledDev = false
  const owners = new Map<string, HydrateCssOwner>()

  return [
    {
      name: 'tanstack-start-core:hydrate-dev-css-virtual',
      apply: 'serve',
      enforce: 'pre',
      applyToEnvironment(env) {
        return opts.isClientEnvironment(env.name)
      },
      configResolved(config) {
        root = config.root
        base = config.base || '/'
        bundledDev = !!config.experimental.bundledDev
      },
      resolveId: {
        filter: {
          id: new RegExp(`^${escapeRegExp(HYDRATE_CSS_VIRTUAL_MODULE)}\\?`),
        },
        handler(id) {
          return resolveViteId(id)
        },
      },
      load: {
        filter: {
          id: new RegExp(
            `^${escapeRegExp(RESOLVED_HYDRATE_CSS_VIRTUAL_MODULE)}\\?`,
          ),
        },
        async handler(id) {
          if (this.environment.mode !== 'dev' || bundledDev) {
            return 'export {}\n'
          }

          const sourceId = decodeHydrateCssSourceId(id)
          if (!sourceId) {
            return 'export {}\n'
          }

          let owner = owners.get(sourceId)
          if (!owner) {
            try {
              await this.environment.transformRequest(
                toClientDevUrl(sourceId, root, base),
              )
            } catch {
              // ignore - source may no longer exist
            }
            owner = owners.get(sourceId)
          }
          if (!owner || owner.entries.length === 0) {
            owners.delete(sourceId)
            return 'export {}\n'
          }

          const { cssUrls, visitedFiles } = await collectClientHydrateCss({
            environment: this.environment,
            rootDirectory: root,
            base,
            entries: owner.entries,
            parse: (code) => this.parse(code),
          })
          owner.visitedFiles = visitedFiles

          return generateHydrateDevCssModule(cssUrls)
        },
      },
      hotUpdate(ctx) {
        if (bundledDev) {
          return
        }

        const changedCleanIds = new Set<string>()
        if (ctx.file) {
          changedCleanIds.add(cleanId(ctx.file))
        }
        for (const mod of ctx.modules) {
          if (mod.id) {
            changedCleanIds.add(cleanId(mod.id))
          }
          if (mod.file) {
            changedCleanIds.add(cleanId(mod.file))
          }
        }

        const childUpdatedVirtualModules: Array<EnvironmentModuleNode> = []

        for (const [sourceId, owner] of owners.entries()) {
          const ownerChanged = changedCleanIds.has(cleanId(sourceId))
          let depChanged = false
          if (!ownerChanged) {
            for (const depFile of owner.visitedFiles) {
              if (changedCleanIds.has(depFile)) {
                depChanged = true
                break
              }
            }
          }

          if (!ownerChanged && !depChanged) {
            continue
          }

          const virtualModule = this.environment.moduleGraph.getModuleById(
            resolveViteId(getHydrateCssVirtualId(sourceId)),
          )
          if (!virtualModule) {
            if (ownerChanged) {
              owners.delete(sourceId)
            }
            continue
          }

          if (virtualModule.importers.size === 0) {
            owners.delete(sourceId)
            continue
          }

          this.environment.moduleGraph.invalidateModule(
            virtualModule,
            undefined,
            ctx.timestamp,
          )

          // If only a transitive dependency changed (not the owner itself),
          // include the active virtual module so Vite refreshes its CSS imports.
          // When the owner itself changed, Vite re-transforms it directly, so
          // removing the last Hydrate boundary prunes the virtual module cleanly.
          if (!ownerChanged) {
            childUpdatedVirtualModules.push(virtualModule)
          }
        }

        if (childUpdatedVirtualModules.length > 0) {
          return mergeHotUpdateModules(ctx.modules, childUpdatedVirtualModules)
        }

        return
      },
    },
    {
      // Runs after startCompilerPlugin and router code-splitting so eager route
      // references whose Hydrate components were split out do not load CSS, and
      // after TS/JSX transforms so this.parse() reads standard JS ASTs.
      name: 'tanstack-start-core:hydrate-dev-css',
      apply: 'serve',
      enforce: 'post',
      applyToEnvironment(env) {
        return opts.isClientEnvironment(env.name)
      },
      transform: {
        filter: {
          id: {
            include: [...opts.transformIdInclude],
          },
        },
        handler(code, id) {
          if (
            this.environment.mode !== 'dev' ||
            bundledDev ||
            HYDRATE_SPLIT_PATTERN.test(id)
          ) {
            return null
          }

          if (!code.includes(tssHydrate)) {
            owners.delete(id)
            return null
          }

          let parsed: unknown
          try {
            parsed = this.parse(code)
          } catch {
            return null
          }

          const { hydrateSplitImports } = extractImportsFromAst(parsed)
          if (hydrateSplitImports.length === 0) {
            owners.delete(id)
            return null
          }

          const existing = owners.get(id)
          owners.set(id, {
            entries: hydrateSplitImports,
            visitedFiles: existing?.visitedFiles ?? new Set(),
          })

          return {
            code: `${code}\nimport ${JSON.stringify(getHydrateCssVirtualId(id))}\n`,
            map: null,
          }
        },
      },
    },
  ]
}
