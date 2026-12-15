import type { AnyRouteMatch, AnyRouter } from '@tanstack/router-core'

// The server lane has one terminal failure. An application ErrorBoundary
// between Match and the router boundary must still see the original error.
type RequestSsr = NonNullable<AnyRouter['serverSsr']>
const loaderErrors = new WeakMap<
  RequestSsr,
  { error: Error; match: AnyRouteMatch }
>()

export function throwLoaderError(
  router: AnyRouter,
  match: AnyRouteMatch,
): never {
  const error = normalizeError(match.error)
  if (router.serverSsr) {
    loaderErrors.set(router.serverSsr, { error, match })
  }
  throw error
}

export function getLoaderSource(request: RequestSsr, error: Error) {
  const failure = loaderErrors.get(request)
  return failure?.error === error ? failure.match : undefined
}

export function finishLoaderError(request: RequestSsr) {
  loaderErrors.delete(request)
}

// Only router-owned boundaries wrap errors for Solid's inline serializer.
export class SsrBoundaryError extends Error {
  readonly #original: Error
  readonly #request: RequestSsr

  constructor(original: Error, request: RequestSsr) {
    super()
    this.#original = original
    this.#request = request
  }

  get original() {
    return this.#original
  }

  get source() {
    return getLoaderSource(this.#request, this.#original)
  }

  handled() {
    if (this.source) {
      finishLoaderError(this.#request)
    }
  }
}

export function normalizeError(thrown: unknown): Error {
  return thrown instanceof Error
    ? thrown
    : new Error(typeof thrown === 'string' ? thrown : 'Unknown error', {
        cause: thrown,
      })
}
