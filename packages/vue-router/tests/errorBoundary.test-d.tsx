import * as Vue from 'vue'
import { expectTypeOf, test } from 'vitest'
import {
  CatchBoundary,
  CatchNotFound,
  ErrorComponent,
  createRootRoute,
  createRouter,
} from '../src'
import type { ErrorComponentProps, NotFoundError } from '../src'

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

test('CatchBoundary and CatchNotFound accept both slot-only and legacy children callers', () => {
  // CatchBoundary — slot-only via Vue.h, JSX, and direct call
  expectTypeOf(
    Vue.h(
      CatchBoundary,
      {
        getResetKey: () => 'key',
        errorComponent: ErrorComponent,
        onCatch: (error) => {
          expectTypeOf(error).toEqualTypeOf<unknown>()
        },
      },
      { default: () => [Vue.h('div')] },
    ),
  ).toEqualTypeOf<Vue.VNode>()

  expectTypeOf(
    <CatchBoundary
      getResetKey={() => 'key'}
      errorComponent={ErrorComponent}
      onCatch={(error) => {
        expectTypeOf(error).toEqualTypeOf<unknown>()
      }}
    >
      <div />
    </CatchBoundary>,
  ).toEqualTypeOf<Vue.VNode>()

  expectTypeOf(
    CatchBoundary(
      { getResetKey: () => 'key' },
      { slots: { default: () => [Vue.h('div')] } },
    ),
  ).toEqualTypeOf<Vue.VNode>()

  // CatchBoundary — legacy children prop via Vue.h and JSX
  expectTypeOf(
    Vue.h(CatchBoundary, {
      getResetKey: () => 'key',
      children: Vue.h('div'),
      errorComponent: ErrorComponent,
      onCatch: (error) => {
        expectTypeOf(error).toEqualTypeOf<unknown>()
      },
    }),
  ).toEqualTypeOf<Vue.VNode>()

  expectTypeOf(
    <CatchBoundary
      getResetKey={() => 'key'}
      errorComponent={ErrorComponent}
      children={<div />}
    />,
  ).toEqualTypeOf<Vue.VNode>()

  // CatchNotFound — slot-only via Vue.h and JSX
  expectTypeOf(
    Vue.h(
      CatchNotFound,
      {
        fallback: (error) => {
          expectTypeOf(error).toEqualTypeOf<NotFoundError>()
          return Vue.h('div')
        },
        onCatch: (error) => {
          expectTypeOf(error).toEqualTypeOf<NotFoundError>()
        },
      },
      { default: () => [Vue.h('div')] },
    ),
  ).toEqualTypeOf<Vue.VNode>()

  expectTypeOf(
    <CatchNotFound
      fallback={(error) => {
        expectTypeOf(error).toEqualTypeOf<NotFoundError>()
        return <div />
      }}
      onCatch={(error) => {
        expectTypeOf(error).toEqualTypeOf<NotFoundError>()
      }}
    >
      <div />
    </CatchNotFound>,
  ).toEqualTypeOf<Vue.VNode>()

  // CatchNotFound — legacy children prop via Vue.h and JSX
  expectTypeOf(
    Vue.h(CatchNotFound, {
      fallback: (error) => {
        expectTypeOf(error).toEqualTypeOf<NotFoundError>()
        return Vue.h('div')
      },
      onCatch: (error) => {
        expectTypeOf(error).toEqualTypeOf<NotFoundError>()
      },
      children: Vue.h('div'),
    }),
  ).toEqualTypeOf<Vue.VNode>()

  expectTypeOf(
    <CatchNotFound
      fallback={(error) => {
        expectTypeOf(error).toEqualTypeOf<NotFoundError>()
        return <div />
      }}
      children={<div />}
    />,
  ).toEqualTypeOf<Vue.VNode>()
})
