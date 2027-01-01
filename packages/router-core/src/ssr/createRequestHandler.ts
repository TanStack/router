import { createServerHistory } from '@tanstack/history'
import { _getRenderedMatches } from '../failure-placement'
import { waitForReason as waitForRequest } from '../await-signal'
import { mergeHeaders } from './headers'
import {
  attachRouterServerSsrUtils,
  getNormalizedURL,
  resolveRequestOrigin,
} from './ssr-server'
import {
  bindSsrResponseToRequest,
  disposeSsrResponse,
  isSsrResponse,
} from './handlerCallback'
import type { HandlerCallback } from './handlerCallback'
import type { AnyHeaders } from './headers'
import type { AnyRouter } from '../router'
import type { ServerManifest } from '../manifest'
import type { SsrStreamingOption } from './streaming'

export type RequestHandler<TRouter extends AnyRouter> = (
  cb: HandlerCallback<TRouter>,
) => Promise<Response>

export { waitForRequest }

function createLateResponseDisposer(signal: AbortSignal) {
  return (result: unknown) => {
    if (result instanceof Response || isSsrResponse(result)) {
      disposeSsrResponse(result, signal.reason)
    }
  }
}

export function createRequestHandler<TRouter extends AnyRouter>({
  createRouter,
  request,
  getRouterManifest,
  ssr,
}: {
  createRouter: () => TRouter
  request: Request
  getRouterManifest?: () => ServerManifest | Promise<ServerManifest>
  ssr?: {
    /** @experimental Choose whether to send an early shell for this document. */
    streaming?: SsrStreamingOption<TRouter>
  }
}): RequestHandler<TRouter> {
  return async (cb) => {
    const signal = request.signal
    signal.throwIfAborted()
    const manifest = getRouterManifest
      ? await waitForRequest(getRouterManifest(), signal)
      : undefined
    signal.throwIfAborted()
    const router = createRouter()
    let responseOwnsCleanup = false

    try {
      const documentSsr = attachRouterServerSsrUtils({
        router,
        request,
        streaming: ssr?.streaming,
        manifest,
      })

      // normalizing and sanitizing the pathname here for server, so we always deal with the same format during SSR.
      const requestUrl = request.url
      const { url } = getNormalizedURL(requestUrl, 'http://localhost')
      const origin = url.origin
      const history = createServerHistory(url.pathname + url.search + url.hash)

      // Update the router with the history and context
      router.update({
        history,
        // A relative request can acquire an origin during normalization.
        origin:
          router.options.origin ??
          (requestUrl.startsWith(origin + '/')
            ? origin
            : resolveRequestOrigin(requestUrl)),
      })

      await router.load({
        _document: documentSsr,
        _signal: signal,
        _skipLocationUpdate: true,
      })
      signal.throwIfAborted()

      const result = router._serverResult
      if (result?.type === 'redirect') {
        return result.response
      }

      await router.serverSsr?.dehydrate({ signal })
      signal.throwIfAborted()

      const responseHeaders = getSsrResponseHeaders(
        router,
        'text/html; charset=UTF-8',
      )

      signal.throwIfAborted()
      const disposeLate = createLateResponseDisposer(signal)
      const response = await waitForRequest(
        cb({
          request,
          router,
          responseHeaders,
        }),
        signal,
        disposeLate,
        disposeLate,
      )
      const ssrResponse = bindSsrResponseToRequest(router, response, signal)
      signal.throwIfAborted()
      responseOwnsCleanup = ssrResponse.serverSsrCleanup === 'stream'
      return ssrResponse.response
    } finally {
      if (!responseOwnsCleanup) {
        // Clean up router SSR state if the callback won't handle it
        // (e.g., if an error occurred before the callback was invoked).
        // Transformed streaming response bodies clean up when consumed/cancelled.
        router.serverSsr?.cleanup()
      }
    }
  }
}

/** @private Shared by standalone and TanStack Start document handlers. */
export function getSsrResponseHeaders(router: AnyRouter, contentType: string) {
  let first: AnyHeaders
  let inputs: Array<AnyHeaders> | undefined
  for (const { headers } of _getRenderedMatches(router.stores.matches.get())) {
    if (!headers) {
      continue
    }
    if (first) {
      ;(inputs ??= [first]).push(headers)
    } else {
      first = headers
    }
  }

  if (!first) {
    return new Headers({ 'content-type': contentType })
  }
  const result = inputs ? mergeHeaders(...inputs) : mergeHeaders(first)
  if (!result.has('content-type')) {
    result.set('content-type', contentType)
  }
  return result
}
