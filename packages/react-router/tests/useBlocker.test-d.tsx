import { expectTypeOf, test } from 'vitest'
import {
  Block,
  createRootRoute,
  createRoute,
  createRouter,
  useBlocker,
} from '@tanstack/react-router'
import type { BlockerResolver } from '@tanstack/react-router'

test('blocker without resolver', () => {
  const rootRoute = createRootRoute()

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })

  const invoicesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'invoices',
  })

  const invoicesIndexRoute = createRoute({
    getParentRoute: () => invoicesRoute,
    path: '/',
  })

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([invoicesIndexRoute]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useBlocker<DefaultRouter, false>).returns.toBeVoid()
})

test('blocker with resolver', () => {
  const rootRoute = createRootRoute()

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })

  const invoicesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'invoices',
  })

  const invoicesIndexRoute = createRoute({
    getParentRoute: () => invoicesRoute,
    path: '/',
  })

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([invoicesIndexRoute]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useBlocker<DefaultRouter, true>).returns.toBeObject()
})

test('shouldBlockFn has corrent action', () => {
  const rootRoute = createRootRoute()

  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
  })

  const invoicesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'invoices',
  })

  const invoicesIndexRoute = createRoute({
    getParentRoute: () => invoicesRoute,
    path: '/',
  })

  const routeTree = rootRoute.addChildren([
    invoicesRoute.addChildren([invoicesIndexRoute]),
    indexRoute,
  ])

  // eslint-disable-next-line unused-imports/no-unused-vars
  const defaultRouter = createRouter({
    routeTree,
  })

  type DefaultRouter = typeof defaultRouter

  expectTypeOf(useBlocker<DefaultRouter>)
    .parameter(0)
    .toHaveProperty('shouldBlockFn')
    .parameter(0)
    .toHaveProperty('action')
    .toEqualTypeOf<'PUSH' | 'REPLACE' | 'FORWARD' | 'BACK' | 'GO'>()

  expectTypeOf(useBlocker<DefaultRouter>)
    .parameter(0)
    .toHaveProperty('shouldBlockFn')
    .parameter(0)
    .toHaveProperty('current')
    .toHaveProperty('routeId')
    .toEqualTypeOf<'__root__' | '/' | '/invoices' | '/invoices/'>()

  expectTypeOf(useBlocker<DefaultRouter>)
    .parameter(0)
    .toHaveProperty('shouldBlockFn')
    .parameter(0)
    .toHaveProperty('next')
    .toHaveProperty('routeId')
    .toEqualTypeOf<'__root__' | '/' | '/invoices' | '/invoices/'>()
})

test('the result of a blocker', () => {
  const useResolver = () =>
    useBlocker({ shouldBlockFn: () => true, withResolver: true })
  expectTypeOf(useResolver).returns.toEqualTypeOf<BlockerResolver>()

  const useNoResolver = () => useBlocker({ shouldBlockFn: () => true })
  expectTypeOf(useNoResolver).returns.toBeVoid()

  // Deprecated
  const useFunction = () => useBlocker(() => true, true)
  expectTypeOf(useFunction).returns.toEqualTypeOf<BlockerResolver>()
  const useCondition = () => useBlocker({ condition: true })
  expectTypeOf(useCondition).returns.toEqualTypeOf<BlockerResolver>()
})

test('the children of Block', () => {
  const withResolver = () => (
    <Block shouldBlockFn={() => true} withResolver>
      {(resolver) => {
        expectTypeOf(resolver).toEqualTypeOf<BlockerResolver>()
        if (resolver.status === 'blocked') {
          expectTypeOf(resolver.action).toEqualTypeOf<
            'PUSH' | 'REPLACE' | 'FORWARD' | 'BACK' | 'GO'
          >()
          expectTypeOf(resolver.proceed).toEqualTypeOf<() => void>()
        } else {
          expectTypeOf(resolver.proceed).toBeUndefined()
        }
        return <p>{resolver.status}</p>
      }}
    </Block>
  )
  expectTypeOf(withResolver).toBeFunction()

  const withoutResolver = () => (
    <Block shouldBlockFn={() => true} withResolver={false}>
      {(resolver) => {
        expectTypeOf(resolver).toBeVoid()
        return <p>text</p>
      }}
    </Block>
  )
  expectTypeOf(withoutResolver).toBeFunction()

  // Deprecated
  const withFunction = () => (
    <Block blockerFn={() => true} condition>
      {(resolver) => {
        expectTypeOf(resolver).toEqualTypeOf<BlockerResolver>()
        return <p>text</p>
      }}
    </Block>
  )
  expectTypeOf(withFunction).toBeFunction()

  // @ts-expect-error - a blocker needs a function that decides
  const withoutFunction = () => <Block withResolver />
  expectTypeOf(withoutFunction).toBeFunction()
})
