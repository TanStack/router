import { expectTypeOf, test } from 'vitest'
import { TSS_SERVER_FUNCTION } from '../constants'
import { createMiddleware } from '../createMiddleware'
import { createServerFn } from '../createServerFn'
import type { Register } from '@tanstack/router-core'
import type { ConstrainValidator, ServerFnReturnType } from '../createServerFn'

test('ServerFnReturnType skips serialization when strict is false', () => {
  expectTypeOf<
    ServerFnReturnType<Register, { func: () => 'func' }, false>
  >().toEqualTypeOf<{
    func: () => 'func'
  }>()
})

test('ServerFnReturnType skips serialization when strict output is false', () => {
  expectTypeOf<
    ServerFnReturnType<Register, { func: () => 'func' }, { output: false }>
  >().toEqualTypeOf<{
    func: () => 'func'
  }>()
})

test('createServerFn can validate Date', () => {
  const validator = createServerFn().validator<
    (input: Date) => { output: 'string' }
  >

  expectTypeOf(validator)
    .parameter(0)
    .toEqualTypeOf<
      ConstrainValidator<Register, 'GET', (input: Date) => { output: 'string' }>
    >()
})

test('ServerFnReturnType distributes Response union', () => {
  expectTypeOf<
    ServerFnReturnType<Register, Response | 'Hello World'>
  >().toEqualTypeOf<Response | 'Hello World'>()
})

test('createMiddleware cannot validate function', () => {
  const validator = createMiddleware({ type: 'function' }).validator<
    (input: { func: () => 'string' }) => { output: 'string' }
  >

  expectTypeOf(validator)
    .parameter(0)
    .toEqualTypeOf<
      ConstrainValidator<
        Register,
        'GET',
        (input: { func: () => 'string' }) => { output: 'string' }
      >
    >()
})

test('createMiddleware can validate Date', () => {
  const validator = createMiddleware({ type: 'function' }).validator<
    (input: Date) => { output: 'string' }
  >

  expectTypeOf(validator)
    .parameter(0)
    .toEqualTypeOf<
      ConstrainValidator<Register, 'GET', (input: Date) => { output: 'string' }>
    >()
})

test('createMiddleware can validate FormData', () => {
  const validator = createMiddleware({ type: 'function' }).validator<
    (input: FormData) => { output: 'string' }
  >

  expectTypeOf(validator)
    .parameter(0)
    .toEqualTypeOf<
      ConstrainValidator<
        Register,
        'GET',
        (input: FormData) => { output: 'string' }
      >
    >()
})

test('createServerFn has TSS_SERVER_FUNCTION symbol set', () => {
  const fn = createServerFn().handler(() => ({}))
  expectTypeOf(fn).toHaveProperty(TSS_SERVER_FUNCTION)
  expectTypeOf(fn[TSS_SERVER_FUNCTION]).toEqualTypeOf<true>()
})
