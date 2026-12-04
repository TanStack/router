import path from 'pathe'
import type { GetConfigFn, TanStackStartCoreOptions } from '../types'

function buildRouteTreeFileFooter(opts: {
  generatedRouteTreePath: string
  startFilePath: string | undefined
  routerFilePath: string
  framework: TanStackStartCoreOptions['framework']
  userFooter: ReadonlyArray<string>
  quoteStyle: 'single' | 'double'
  semicolons: boolean
  disableTypes: boolean
}): Array<string> {
  // (in the route tree's code style, like the generator's own output)
  const q = opts.quoteStyle === 'double' ? '"' : "'"
  const semi = opts.semicolons ? ';' : ''
  const quoted = (value: string) =>
    `${q}${value.replaceAll('\\', '\\\\').replaceAll(q, `\\${q}`)}${q}`

  function getImportPath(absolutePath: string) {
    let relativePath = path.relative(
      path.dirname(opts.generatedRouteTreePath),
      absolutePath,
    )

    if (!relativePath.startsWith('.')) {
      relativePath = './' + relativePath
    }

    return relativePath
  }

  // (every block is a type: a JavaScript route tree has none)
  function appendFooterBlock(lines: Array<string>, block: string) {
    if (!block || opts.disableTypes) {
      return
    }

    if (lines.length > 0) {
      lines[lines.length - 1] += `\n${block}`
      return
    }

    lines.push(block)
  }

  const footer: Array<string> = []

  appendFooterBlock(
    footer,
    `import type { getRouter } from ${quoted(getImportPath(opts.routerFilePath))}${semi}`,
  )

  if (opts.startFilePath) {
    appendFooterBlock(
      footer,
      `import type { startInstance } from ${quoted(getImportPath(opts.startFilePath))}${semi}`,
    )
  } else {
    appendFooterBlock(
      footer,
      `import type { createStart } from ${quoted(`@tanstack/${opts.framework}-start`)}${semi}`,
    )
  }

  appendFooterBlock(
    footer,
    `declare module ${quoted(`@tanstack/${opts.framework}-start`)} {
  interface Register {
    ssr: true${semi}
    router: Awaited<ReturnType<typeof getRouter>>${semi}`,
  )

  if (opts.startFilePath) {
    appendFooterBlock(
      footer,
      `    config: Awaited<ReturnType<typeof startInstance.getOptions>>${semi}`,
    )
  }

  appendFooterBlock(
    footer,
    `  }
}`,
  )

  footer.push(...opts.userFooter)

  return footer
}

/** The app's own `router.routeTreeFileFooter` lines (the client's route tree has only these). */
export function userRouteTreeFooter(getConfig: GetConfigFn): Array<string> {
  const footer = getConfig().startConfig.router.routeTreeFileFooter
  if (!footer) {
    return []
  }
  return Array.isArray(footer) ? footer : footer()
}

export function buildRouteTreeFileFooterFromConfig(opts: {
  generatedRouteTreePath: string
  getConfig: GetConfigFn
  corePluginOpts: TanStackStartCoreOptions
}): Array<string> {
  const { startConfig, resolvedStartConfig } = opts.getConfig()
  return buildRouteTreeFileFooter({
    generatedRouteTreePath: opts.generatedRouteTreePath,
    startFilePath: resolvedStartConfig.startFilePath,
    routerFilePath: resolvedStartConfig.routerFilePath,
    framework: opts.corePluginOpts.framework,
    userFooter: userRouteTreeFooter(opts.getConfig),
    quoteStyle: startConfig.router.quoteStyle,
    semicolons: startConfig.router.semicolons,
    disableTypes: startConfig.router.disableTypes,
  })
}
