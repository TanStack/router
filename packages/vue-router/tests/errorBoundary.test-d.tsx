import { expectTypeOf, test } from 'vitest'
import {
  CatchBoundary,
  CatchNotFound,
  createRootRoute,
  createRouter,
} from '../src'
import type { ErrorComponentProps, NotFoundError } from '../src'

test('boundary slots infer the error passed to onCatch', () => (
  <CatchBoundary
    getResetKey={() => 0}
    onCatch={(error) => expectTypeOf(error).toEqualTypeOf<unknown>()}
  >
    <CatchNotFound
      onCatch={(error) => expectTypeOf(error).toEqualTypeOf<NotFoundError>()}
    >
      <p />
    </CatchNotFound>
  </CatchBoundary>
))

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
