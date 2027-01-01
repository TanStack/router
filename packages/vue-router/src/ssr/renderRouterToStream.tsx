import * as Vue from 'vue'
import { renderToString, renderToWebStream } from 'vue/server-renderer'
import {
  createSsrStreamResponse,
  getSsrStatus,
  shouldStreamRender,
  transformReadableStreamWithRouter,
  transformRenderedHtmlWithRouter,
  waitForRequest,
} from '@tanstack/router-core/ssr/server'
import type { AnyRouter } from '@tanstack/router-core'
import type { Component } from 'vue'

const DOCTYPE = new TextEncoder().encode('<!DOCTYPE html>')

// Vue reports unhandled setup/render errors to the app and may otherwise
// resolve the render with an empty comment where the component failed.
export function renderAppToString(app: Vue.App) {
  return new Promise<string>((resolve, reject) => {
    app.config.errorHandler = reject
    renderToString(app).then(resolve, reject)
  })
}

/** The router transport needs `<html>` as the outer root, not a fragment. */
export function warnUnlessHtmlRoot(html: string) {
  if (process.env.NODE_ENV !== 'production' && !html.startsWith('<html')) {
    console.warn(
      'TanStack Router: the Vue root component must render <html> as its outer element. A fragment or array root breaks streamed hydration scripts.',
    )
  }
}

export const renderRouterToStream = async ({
  request,
  router,
  responseHeaders,
  App,
}: {
  request: Request
  router: AnyRouter
  responseHeaders: Headers
  App: Component
}) => {
  const signal = request.signal
  if (signal.aborted) {
    router.serverSsr?.cleanup()
    throw signal.reason
  }

  try {
    const app = Vue.createSSRApp(App, { router })
    if (!shouldStreamRender(router, request)) {
      const html = await waitForRequest(renderAppToString(app), signal)
      warnUnlessHtmlRoot(html)
      const body = transformRenderedHtmlWithRouter(router, html, { signal })
      const response = new Response(body, {
        status: getSsrStatus(router),
        headers: responseHeaders,
      })
      return typeof body === 'string'
        ? response
        : createSsrStreamResponse(router, response)
    }

    // Vue may report setup errors synchronously, before there's a response.
    let failure: { cause: unknown } | undefined
    app.config.errorHandler = (cause) => {
      failure ??= { cause }
    }
    const source = renderToWebStream(app)
    if (failure) {
      void source.cancel(failure.cause).catch(console.error)
      throw failure.cause
    }
    const readable = source.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        start(controller) {
          app.config.errorHandler = (error) => controller.error(error)
          // Copy per request because the router transform forwards whole chunks
          // zero-copy and a downstream transfer/detach must not detach DOCTYPE.
          controller.enqueue(DOCTYPE.slice())
        },
      }),
    )
    const responseStream = transformReadableStreamWithRouter(router, readable, {
      signal,
    })

    return createSsrStreamResponse(
      router,
      new Response(responseStream, {
        status: getSsrStatus(router),
        headers: responseHeaders,
      }),
    )
  } catch (error) {
    router.serverSsr?.cleanup()
    throw error
  }
}
