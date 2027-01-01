import { PassThrough, Readable } from 'node:stream'
import ReactDOMServer from 'react-dom/server'
import {
  createSsrStreamResponse,
  getSsrStatus,
  shouldStreamRender,
  transformReadableStreamWithRouter,
  waitForRequest,
} from '@tanstack/router-core/ssr/server'
import type { AnyRouter } from '@tanstack/router-core'
import type { ReactNode } from 'react'

// React 19 emits the document close as a postamble. React 18 can still
// append Suspense patches after it, even on the readable renderer.
const documentCloseAtEnd = ReactDOMServer.version?.startsWith('19.')

const noop = () => {}

function createCleanupAbortError() {
  const error = new Error('SSR stream transform aborted by router SSR cleanup')
  error.name = 'AbortError'
  return error
}

type ReactRenderOnError = NonNullable<
  ReactDOMServer.RenderToPipeableStreamOptions['onError']
>

export const renderRouterToStream = async ({
  request,
  router,
  responseHeaders,
  children,
  onError: reportError,
}: {
  request: Request
  router: AnyRouter
  responseHeaders: Headers
  children: ReactNode
  /**
   * Called for each error React reports while rendering, with the same
   * arguments and return value as the `onError` option of React's streaming
   * renderers: return a string to send it to the client as the error's
   * `digest`. React 18 passes only the error, so `errorInfo` can be
   * undefined. Not called for errors caused by the request being aborted.
   * Without it, errors are written with `console.error`.
   */
  onError?: (
    error: unknown,
    errorInfo: Parameters<ReactRenderOnError>[1] | undefined,
  ) => ReturnType<ReactRenderOnError>
}) => {
  const signal = request.signal
  if (signal.aborted) {
    router.serverSsr?.cleanup()
    throw signal.reason
  }
  if (!router.serverSsr) {
    throw new Error('Invariant failed: router.serverSsr is required')
  }
  let rendererTeardown = false
  let installingTransform = false
  const progressive = shouldStreamRender(router, request)
  const onError =
    (
      renderer: string,
    ): ReactDOMServer.RenderToPipeableStreamOptions['onError'] =>
    (error, info) => {
      if (rendererTeardown || installingTransform || signal.aborted) {
        return
      }
      if (reportError) {
        return reportError(error, info)
      }
      console.error(`Error in ${renderer}:`, error, info)
    }

  try {
    let responseStream: ReadableStream<Uint8Array>
    if (typeof ReactDOMServer.renderToReadableStream === 'function') {
      const stream = await ReactDOMServer.renderToReadableStream(children, {
        signal,
        nonce: router.options.ssr?.nonce,
        progressiveChunkSize: Number.POSITIVE_INFINITY,
        onError: onError('renderToReadableStream'),
      })

      const rendererAbort = progressive ? undefined : new AbortController()
      const ready =
        rendererAbort && waitForRequest(stream.allReady, rendererAbort.signal)
      try {
        signal.throwIfAborted()
        if (!router.serverSsr) {
          throw createCleanupAbortError()
        }
        installingTransform = true
        responseStream = transformReadableStreamWithRouter(router, stream, {
          rendererSafePoint: 'script-close',
          _documentCloseAtEnd: documentCloseAtEnd,
          signal,
          _rendererReady: ready,
          onAbort(reason) {
            rendererTeardown = true
            rendererAbort?.abort(reason)
          },
        })
      } catch (error) {
        rendererTeardown = true
        rendererAbort?.abort(error)
        void ready?.catch(noop)
        if (!stream.locked) {
          void stream.cancel(error).catch(noop)
        }
        throw error
      } finally {
        installingTransform = false
      }

      if (rendererAbort) {
        await ready
        rendererAbort.signal.throwIfAborted()
      }
    } else if (typeof ReactDOMServer.renderToPipeableStream === 'function') {
      const reactAppPassthrough = new PassThrough()
      let pipeable:
        | ReturnType<typeof ReactDOMServer.renderToPipeableStream>
        | undefined
      let resolveReady!: () => void
      const ready = new Promise<void>((resolve) => {
        resolveReady = resolve
      })
      const rendererAbort = new AbortController()
      const abortPipeable = (reason?: unknown) => {
        if (rendererTeardown) {
          return
        }
        rendererTeardown = true
        rendererAbort.abort(reason)
        try {
          pipeable?.abort(reason)
        } catch {
          // ignore — React may throw if already aborted/finished
        }
      }
      try {
        pipeable = ReactDOMServer.renderToPipeableStream(children, {
          nonce: router.options.ssr?.nonce,
          progressiveChunkSize: Number.POSITIVE_INFINITY,
          ...(progressive
            ? { onShellReady: resolveReady }
            : { onAllReady: resolveReady }),
          onError: onError('renderToPipeableStream'),
          onShellError: (error) => rendererAbort.abort(error),
        })
        responseStream = transformReadableStreamWithRouter(
          router,
          Readable.toWeb(reactAppPassthrough),
          {
            rendererSafePoint: 'script-close',
            _documentCloseAtEnd: documentCloseAtEnd,
            signal,
            onAbort: abortPipeable,
          },
        )

        await waitForRequest(ready, rendererAbort.signal)
        rendererAbort.signal.throwIfAborted()
        pipeable.pipe(reactAppPassthrough)
      } catch (error) {
        abortPipeable(error)
        throw error
      }
    } else {
      throw new Error(
        'No renderToReadableStream or renderToPipeableStream found in react-dom/server. Ensure you are using a version of react-dom that supports streaming.',
      )
    }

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
