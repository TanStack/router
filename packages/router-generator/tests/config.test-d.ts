import { expectTypeOf, test } from 'vitest'
import {
  configSchema,
  getConfig,
  parseConfig,
} from '@tanstack/router-generator'
import type {
  Config,
  ConfigInput,
  ConfigOutput,
} from '@tanstack/router-generator'

type Expand<T> = { [Key in keyof T]: T[Key] }

test('generator config input and output match the schema', () => {
  expectTypeOf<Expand<ConfigInput>>().toEqualTypeOf<
    (typeof configSchema)['_input']
  >()
  expectTypeOf<ConfigOutput>().toEqualTypeOf<(typeof configSchema)['_output']>()
  expectTypeOf<Config>().toEqualTypeOf<ConfigOutput>()

  expectTypeOf(getConfig).parameter(0).toEqualTypeOf<ConfigInput | undefined>()
  expectTypeOf(getConfig).returns.toEqualTypeOf<ConfigOutput>()
  expectTypeOf(parseConfig).parameter(0).toEqualTypeOf<unknown>()
  expectTypeOf(parseConfig).returns.toEqualTypeOf<ConfigOutput>()
  expectTypeOf<ConfigInput['routesDirectory']>().toEqualTypeOf<
    string | undefined
  >()
  expectTypeOf<ConfigOutput['routesDirectory']>().toEqualTypeOf<string>()
})
