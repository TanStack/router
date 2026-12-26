import { expectTypeOf, test } from 'vitest'
import {
  createRootRoute,
  createRoute,
  createRouter,
  isRedirect,
  redirect,
} from '@tanstack/react-router'
import type { AnyRedirect } from '@tanstack/react-router'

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

const invoiceRoute = createRoute({
  getParentRoute: () => invoicesRoute,
  path: '$invoiceId',
  validateSearch: () => ({ page: 0 }),
})

const routeTree = rootRoute.addChildren([
  invoicesRoute.addChildren([invoicesIndexRoute, invoiceRoute]),
  indexRoute,
])

const defaultRouter = createRouter({
  routeTree,
})

type DefaultRouter = typeof defaultRouter

test('can redirect to valid route', () => {
  expectTypeOf(redirect<DefaultRouter, '/invoices', string>)
    .parameter(0)
    .toHaveProperty('to')
    .toEqualTypeOf<'/' | '/invoices' | '/invoices/$invoiceId' | '.' | '..'>()
})

// An app that emits declarations can export these functions only if their types
// consist of public names (TS2742, TS4023, TS4058).
export const getRedirect = (error: Error) =>
  isRedirect(error) ? error : undefined
export const getRedirectOptions = (value: unknown) =>
  isRedirect(value) ? value.options : undefined

test('isRedirect narrows a value to a redirect', () => {
  expectTypeOf(getRedirect).returns.toEqualTypeOf<
    (Error & AnyRedirect) | undefined
  >()
  expectTypeOf(getRedirectOptions).returns.toEqualTypeOf<
    AnyRedirect['options'] | undefined
  >()
})
