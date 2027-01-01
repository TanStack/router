import { _createRouteClass, notFound } from '@tanstack/router-core'
import React from 'react'
import { useNavigate } from './useNavigate'
import { useMatchField } from './useMatch'
import { useRouter } from './useRouter'
import { Link } from './link'
import type {
  AnyRouteMatch,
  CreateFileRouteFn,
  CreateLazyFileRouteFn,
  CreateLazyRouteFn,
  CreateRootRouteFn,
  CreateRootRouteWithContextFn,
  CreateRouteFn,
  ErrorComponentProps,
  GetRouteApiFn,
  NotFoundError,
  NotFoundRouteProps,
  UseNavigateResult,
} from '@tanstack/router-core'
import type { UseLoaderDataRoute } from './useLoaderData'
import type { UseMatchRoute } from './useMatch'
import type { UseLoaderDepsRoute } from './useLoaderDeps'
import type { UseParamsRoute } from './useParams'
import type { UseSearchRoute } from './useSearch'
import type { UseRouteContextRoute } from './useRouteContext'
import type { LinkComponentRoute } from './link'

declare module '@tanstack/router-core' {
  export interface UpdatableRouteOptionsExtensions {
    component?: RouteComponent
    errorComponent?: false | null | undefined | ErrorRouteComponent
    notFoundComponent?: NotFoundRouteComponent
    pendingComponent?: RouteComponent
  }

  export interface RootRouteOptionsExtensions {
    shellComponent?: ({
      children,
    }: {
      children: React.ReactNode
    }) => React.ReactNode
  }

  export interface RouteExtensions<
    in out TId extends string,
    in out TFullPath extends string,
  > {
    useMatch: UseMatchRoute<TId>
    useRouteContext: UseRouteContextRoute<TId>
    useSearch: UseSearchRoute<TId>
    useParams: UseParamsRoute<TId>
    useLoaderDeps: UseLoaderDepsRoute<TId>
    useLoaderData: UseLoaderDataRoute<TId>
    useNavigate: (this: { id: string }) => UseNavigateResult<TFullPath>
    Link: LinkComponentRoute<TFullPath>
  }
}

// A route API doesn't know its path. The router can be another one that does not
// have the route, for example in a test.
const useFullPath = (route: { id: string; fullPath?: string }): any =>
  // eslint-disable-next-line react-hooks/rules-of-hooks -- static per object
  route.fullPath ?? useRouter().routesById[route.id]?.fullPath

const fieldHook = (field?: keyof AnyRouteMatch) =>
  function (this: { id: string }, opts?: object): any {
    return useMatchField({ ...opts, from: this.id }, field)
  }

// JSX calls a component without its route, so every route needs its own link.
const createRouteLink = (route: { id: string; fullPath?: string }) =>
  React.forwardRef((props: any, ref: any) => (
    <Link ref={ref} from={useFullPath(route) as never} {...props} />
  ))

const routeLinks: Record<string, ReturnType<typeof createRouteLink>> = {}

class ReactRoute extends _createRouteClass({
  useMatch: fieldHook(),
  useRouteContext: fieldHook('context'),
  useSearch: fieldHook('search'),
  useParams: fieldHook('_strictParams'),
  useLoaderDeps: fieldHook('loaderDeps'),
  useLoaderData: fieldHook('loaderData'),
  useNavigate() {
    return useNavigate({ from: useFullPath(this) })
  },
}) {
  // React replaces the element of a link that is a new component. By ID, so that
  // copies of a route have the same link, also if they can't be changed.
  get Link() {
    return this.id
      ? (routeLinks[this.id] ??= createRouteLink({
          id: this.id,
          fullPath: this.fullPath,
        }))
      : createRouteLink(this)
  }
}

// These know their ID without a tree.
const createRouteWithId = (options: { id: any }): any =>
  Object.assign(new ReactRoute(options), { id: options.id })

/**
 * Returns a route-specific API that exposes type-safe hooks pre-bound
 * to a single route ID. Useful for consuming a route's APIs from files
 * where the route object isn't directly imported (e.g. code-split files).
 *
 * @param id Route ID string literal for the target route.
 * @returns A `RouteApi` instance bound to the given route ID.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/getRouteApiFunction
 */
export const getRouteApi: GetRouteApiFn = (id) =>
  Object.assign(createRouteWithId({ id }), {
    notFound: (opts?: NotFoundError) => notFound({ routeId: id, ...opts }),
  })

/**
 * Creates a non-root Route instance for code-based routing.
 *
 * Use this to define a route that will be composed into a route tree
 * (typically via a parent route's `addChildren`). If you're using file-based
 * routing, prefer `createFileRoute`.
 *
 * @param options Route options (path, component, loader, context, etc.).
 * @returns A Route instance to be attached to the route tree.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/createRouteFunction
 */
export const createRoute: CreateRouteFn = (options) =>
  new ReactRoute(options) as any

/**
 * Creates a root Route instance used to build your route tree.
 *
 * Typically paired with `createRouter({ routeTree })`. If you need to require
 * a typed router context, use `createRootRouteWithContext` instead.
 *
 * @param options Root route options (component, error, pending, etc.).
 * @returns A root route instance.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/createRootRouteFunction
 */
export const createRootRoute: CreateRootRouteFn = createRoute as any

/**
 * Creates a root route factory that requires a router context type.
 *
 * Use when your root route expects `context` to be provided to `createRouter`.
 * The returned function behaves like `createRootRoute` but enforces a context type.
 *
 * @returns A factory function to configure and return a root route.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/createRootRouteWithContextFunction
 */
export const createRootRouteWithContext: CreateRootRouteWithContextFn = () =>
  createRootRoute

/**
 * Creates a file-based Route factory for a given path.
 *
 * Used by TanStack Router's file-based routing to associate a file with a
 * route. The returned function accepts standard route options. In normal usage
 * the `path` string is inserted and maintained by the `tsr` generator.
 *
 * @param path File path literal for the route (usually auto-generated).
 * @returns A function that accepts Route options and returns a Route instance.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/createFileRouteFunction
 */
export const createFileRoute: CreateFileRouteFn = () => createRoute as any

/**
 * Creates a lazily-configurable code-based route stub by ID.
 *
 * Use this for code-splitting with code-based routes. The returned function
 * accepts only non-critical route options like `component`, `pendingComponent`,
 * `errorComponent`, and `notFoundComponent` which are applied when the route
 * is matched.
 *
 * @param id Route ID string literal to associate with the lazy route.
 * @returns A function that accepts lazy route options and returns a `LazyRoute`.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/createLazyRouteFunction
 */
export const createLazyRoute: CreateLazyRouteFn = (id) => (options) =>
  createRouteWithId({ id, ...options })

/**
 * Creates a lazily-configurable file-based route stub by file path.
 *
 * Use this for code-splitting with file-based routes (eg. `.lazy.tsx` files).
 * The returned function accepts only non-critical route options like
 * `component`, `pendingComponent`, `errorComponent`, and `notFoundComponent`.
 *
 * @param id File path literal for the route file.
 * @returns A function that accepts lazy route options and returns a `LazyRoute`.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/createLazyFileRouteFunction
 */
export const createLazyFileRoute: CreateLazyFileRouteFn = createLazyRoute as any

export interface DefaultRouteTypes<TProps> {
  component:
    | ((props: TProps) => any)
    | React.LazyExoticComponent<(props: TProps) => any>
}
export interface RouteTypes<TProps> extends DefaultRouteTypes<TProps> {}

export type AsyncRouteComponent<TProps> = RouteTypes<TProps>['component'] & {
  preload?: () => Promise<void> | undefined
}

export type RouteComponent = AsyncRouteComponent<{}>

export type ErrorRouteComponent = AsyncRouteComponent<ErrorComponentProps>

export type NotFoundRouteComponent = RouteTypes<NotFoundRouteProps>['component']
