import { getConfig } from '@tanstack/router-generator'
import { createRouterGeneratorPlugin } from './router-generator-plugin'
import { createRouterCodeSplitterPlugin } from './router-code-splitter-plugin'
import { createRouterHmrPlugin } from './router-hmr-plugin'
import { createRouterPluginContext } from './router-plugin-context'
import type { Config } from './config'
import type { HmrStyle } from './hmr'
import type { PluginBuilder as BunPluginBuilder } from 'bun'
import type {
  RspackCompiler,
  UnpluginFactory,
  UnpluginOptions,
  WebpackCompiler,
} from 'unplugin'

const INLINE_CSS_DEFAULT_DEFINES = {
  'process.env.TSS_INLINE_CSS_ENABLED': JSON.stringify('false'),
  'import.meta.env.TSS_INLINE_CSS_ENABLED': JSON.stringify('false'),
}

type EsbuildOptionsWithDefine = Parameters<
  NonNullable<NonNullable<UnpluginOptions['esbuild']>['config']>
>[0]

function applyWebpackInlineCssDefaultDefinePlugin(compiler: WebpackCompiler) {
  new compiler.webpack.DefinePlugin(INLINE_CSS_DEFAULT_DEFINES).apply(compiler)
}

function applyRspackInlineCssDefaultDefinePlugin(compiler: RspackCompiler) {
  new compiler.webpack.DefinePlugin(INLINE_CSS_DEFAULT_DEFINES).apply(compiler)
}

export const unpluginRouterComposedFactory: UnpluginFactory<
  Partial<Config | (() => Config)> | undefined
> = (options = {}, meta) => {
  const ROOT: string = process.cwd()
  const userConfig = getConfig(
    (typeof options === 'function' ? options() : options) as Partial<Config>,
    ROOT,
  )
  const routerPluginContext = createRouterPluginContext()
  // webpack and Rspack share webpack's `import.meta.webpackHot` HMR API.
  const hmrStyle: HmrStyle =
    meta.framework === 'webpack' || meta.framework === 'rspack'
      ? 'webpack'
      : 'vite'

  const getPlugin = (plugin: ReturnType<UnpluginFactory<any>>) => {
    if (!Array.isArray(plugin)) {
      return [plugin]
    }
    return plugin
  }

  const routerGenerator = getPlugin(
    createRouterGeneratorPlugin(
      options,
      routerPluginContext,
      undefined,
      meta.framework,
    ),
  )
  const routerCodeSplitter = getPlugin(
    createRouterCodeSplitterPlugin(
      options,
      routerPluginContext,
      hmrStyle,
      meta.framework,
    ),
  )

  const result = [
    {
      name: 'tanstack:router-inline-css-defaults',
      bun: {
        setup(build: BunPluginBuilder) {
          build.config.define = {
            ...INLINE_CSS_DEFAULT_DEFINES,
            ...build.config.define,
          }
        },
      },
      vite: {
        config() {
          return {
            define: {
              ...INLINE_CSS_DEFAULT_DEFINES,
            },
          }
        },
      },
      webpack(compiler: WebpackCompiler) {
        applyWebpackInlineCssDefaultDefinePlugin(compiler)
      },
      rspack(compiler: RspackCompiler) {
        applyRspackInlineCssDefaultDefinePlugin(compiler)
      },
      esbuild: {
        config(options: EsbuildOptionsWithDefine) {
          options.define = {
            ...INLINE_CSS_DEFAULT_DEFINES,
            ...options.define,
          }
        },
      },
    },
    ...routerGenerator,
  ]
  if (userConfig.autoCodeSplitting) {
    result.push(...routerCodeSplitter)
  }

  const isProduction = process.env.NODE_ENV === 'production'

  if (
    (meta.framework === 'bun' || !isProduction) &&
    !userConfig.autoCodeSplitting
  ) {
    const routerHmr = getPlugin(
      createRouterHmrPlugin(
        options,
        routerPluginContext,
        hmrStyle,
        meta.framework,
      ),
    )
    result.push(...routerHmr)
  }
  return result
}
