import { expectTypeOf, test } from 'vitest'
import { configSchema, getConfig } from '@tanstack/router-plugin'
import esbuild, {
  TanStackRouterGeneratorEsbuild,
} from '@tanstack/router-plugin/esbuild'
import rspack, {
  TanStackRouterGeneratorRspack,
} from '@tanstack/router-plugin/rspack'
import vite, { tanstackRouterGenerator } from '@tanstack/router-plugin/vite'
import webpack, {
  TanStackRouterGeneratorWebpack,
} from '@tanstack/router-plugin/webpack'
import type { Config, ConfigInput, ConfigOutput } from '@tanstack/router-plugin'

type Expand<T> = { [Key in keyof T]: T[Key] }
type PluginOptions = ConfigInput | (() => ConfigOutput) | undefined

test('plugin config input and output match the schema', () => {
  expectTypeOf<Expand<ConfigInput>>().toEqualTypeOf<
    (typeof configSchema)['_input']
  >()
  expectTypeOf<ConfigOutput>().toEqualTypeOf<(typeof configSchema)['_output']>()
  expectTypeOf<Config>().toEqualTypeOf<ConfigOutput>()
  expectTypeOf(getConfig).parameter(0).toEqualTypeOf<ConfigInput>()
  expectTypeOf(getConfig).returns.toEqualTypeOf<ConfigOutput>()
})

test('bundler options use the public config input type', () => {
  expectTypeOf(vite).parameter(0).toEqualTypeOf<PluginOptions>()
  expectTypeOf(esbuild).parameter(0).toEqualTypeOf<PluginOptions>()
  expectTypeOf(webpack).parameter(0).toEqualTypeOf<PluginOptions>()
  expectTypeOf(rspack).parameter(0).toEqualTypeOf<PluginOptions>()
  expectTypeOf(tanstackRouterGenerator)
    .parameter(0)
    .toEqualTypeOf<PluginOptions>()
  expectTypeOf(TanStackRouterGeneratorEsbuild)
    .parameter(0)
    .toEqualTypeOf<PluginOptions>()
  expectTypeOf(TanStackRouterGeneratorWebpack)
    .parameter(0)
    .toEqualTypeOf<ConfigInput | undefined>()
  expectTypeOf(TanStackRouterGeneratorRspack)
    .parameter(0)
    .toEqualTypeOf<ConfigInput | (() => ConfigInput) | undefined>()
})
