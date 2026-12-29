import { expectTypeOf, test } from 'vitest'
import { createRootRoute, createRouter } from '@tanstack/vue-router'
import type { ErrorComponentProps } from '@tanstack/vue-router'

test('only boundary errors default to unknown', () => {
  expectTypeOf<ErrorComponentProps['error']>().toEqualTypeOf<unknown>()
  expectTypeOf<ErrorComponentProps<Error>['error']>().toEqualTypeOf<Error>()
  const routeTree = createRootRoute({
    errorComponent: ({ error }) => {
      expectTypeOf(error).toEqualTypeOf<unknown>()
      return <div />
    },
    onCatch: (error) => {
      expectTypeOf(error).toEqualTypeOf<unknown>()
    },
    onError: (error) => {
      expectTypeOf(error).toBeAny()
    },
  })
  createRouter({
    routeTree,
    defaultErrorComponent: ({ error }) => {
      expectTypeOf(error).toEqualTypeOf<unknown>()
      return <div />
    },
    defaultOnCatch: (error) => {
      expectTypeOf(error).toEqualTypeOf<unknown>()
    },
  })
})
