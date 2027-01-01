import type { NavigateOptions, ToOptions } from './link'
import type { AnyRouter, RegisteredRouter } from './router'

// Data from elsewhere cannot carry a symbol key, so a loader never redirects by
// accident. An app can load two copies of this module: they share the symbol.
const redirectBrand: unique symbol = Symbol.for('tanstack.redirect')

// Not a plain object. Libraries copy and serialize those without the brand, so
// a redirect that a query cache or a stream holds would turn into data.
class RouterRedirect {
  constructor(public options: AnyRedirect['options']) {}

  get [redirectBrand](): true {
    return true
  }
}

/**
 * A redirect to any route of any router. The options that depend on the routes
 * are `any`, so every redirect is assignable and `isRedirect` narrows a union.
 */
export interface AnyRedirect {
  [redirectBrand]: true
  options: Omit<
    RedirectOptions<any, any, any, any, any>,
    keyof ToOptions<any, any, any, any, any>
  > & { [TOption in keyof ToOptions<any, any, any, any, any>]?: any }
}

/**
 * @link [API Docs](https://tanstack.com/router/latest/docs/framework/react/api/router/RedirectType)
 */
export type Redirect<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = Omit<AnyRedirect, 'options'> & {
  options: RedirectOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>
}

export type RedirectOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '.',
> = {
  href?: string
  /**
   * @deprecated Use `statusCode` instead
   **/
  code?: number
  /**
   * The HTTP status code to use when redirecting.
   * @link [API Docs](https://tanstack.com/router/latest/docs/framework/react/api/router/RedirectType#statuscode-property)
   */
  statusCode?: number
  /**
   * If provided, will throw the redirect object instead of returning it. This can be useful in places where `throwing` in a function might cause it to have a return type of `never`. In that case, you can use `redirect({ throw: true })` to throw the redirect object instead of returning it.
   * @link [API Docs](https://tanstack.com/router/latest/docs/framework/react/api/router/RedirectType#throw-property)
   */
  throw?: any
  /**
   * The HTTP headers to use when redirecting.
   * @link [API Docs](https://tanstack.com/router/latest/docs/framework/react/api/router/RedirectType#headers-property)
   */
  headers?: HeadersInit
} & NavigateOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>

export type ResolvedRedirect<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string = '',
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = '',
> = Redirect<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>

/**
 * Options for route-bound redirect. A relative `to` starts at the path of the route.
 * @link [API Docs](https://tanstack.com/router/latest/docs/framework/react/api/router/RedirectType)
 */
export type RedirectOptionsRoute<
  TDefaultFrom extends string = string,
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = undefined,
  TMaskTo extends string = '',
> = Omit<
  RedirectOptions<TRouter, TDefaultFrom, TTo, TDefaultFrom, TMaskTo>,
  'from'
>

/**
 * A redirect function bound to a specific route. A relative `to` starts at the path of the route.
 * This enables relative redirects like `Route.redirect({ to: './overview' })`.
 * @link [API Docs](https://tanstack.com/router/latest/docs/framework/react/api/router/RedirectType)
 */
export interface RedirectFnRoute<in out TDefaultFrom extends string = string> {
  <
    TRouter extends AnyRouter = RegisteredRouter,
    const TTo extends string | undefined = undefined,
    const TMaskTo extends string = '',
  >(
    this: { id: string },
    opts: RedirectOptionsRoute<TDefaultFrom, TRouter, TTo, TMaskTo>,
  ): Redirect<TRouter, TDefaultFrom, TTo, TDefaultFrom, TMaskTo>
}

/**
 * Create a redirect understood by TanStack Router.
 *
 * Use from route `loader`/`beforeLoad` or server functions to trigger a
 * navigation. If `throw: true` is set, the redirect is thrown instead of
 * returned. External `href` values are classified as full-document
 * navigations when the router resolves the redirect.
 *
 * @param opts Options for the redirect. Common fields:
 * - `href`: absolute URL for external redirects.
 * - `statusCode`: HTTP status code to use (defaults to 307).
 * - `headers`: additional headers for the HTTP response of a server.
 * - Standard navigation options like `to`, `params`, `search`, `replace`,
 *   and `reloadDocument` for internal redirects.
 * @returns An object that holds the options. It is not a `Response`: the server
 * creates that from the options.
 * @link https://tanstack.com/router/latest/docs/framework/react/api/router/redirectFunction
 */
export function redirect<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = '.',
  const TFrom extends string = string,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = '',
>(
  opts: RedirectOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
): Redirect<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> {
  const options = { ...opts } as AnyRedirect['options']
  if (opts.headers) {
    // A copy, because the server reads the headers later.
    const headers = (options.headers = new Headers(opts.headers))
    // A `Location` header replaces the `href`.
    options.href = headers.get('Location') || opts.href
  }
  const redirect = new RouterRedirect(options)

  if (opts.throw) {
    throw redirect
  }

  return redirect as Redirect<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>
}

/** Check whether a value was created by `redirect()`. */
export function isRedirect(obj: any): obj is AnyRedirect {
  return obj?.[redirectBrand] === true
}

/** True if value is a redirect with a resolved `href` location. */
export function isResolvedRedirect(
  obj: any,
): obj is AnyRedirect & { options: { href: string } } {
  return isRedirect(obj) && !!obj.options.href
}

/** Parse a serialized redirect object back into a redirect. */
export function parseRedirect(obj: any) {
  return obj?.isSerializedRedirect ? redirect(obj) : undefined
}
