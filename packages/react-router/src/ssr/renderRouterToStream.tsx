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

const noop = () => {}

function releaseReaderLock(reader: ReadableStreamDefaultReader<Uint8Array>) {
  try {
    reader.releaseLock()
  } catch {
    // ignore — reader may already be released
  }
}

function createCleanupAbortError() {
  const error = new Error('SSR stream transform aborted by router SSR cleanup')
  error.name = 'AbortError'
  return error
}

export const renderRouterToStream = async ({
  request,
  router,
  responseHeaders,
  children,
}: {
  request: Request
  router: AnyRouter
  responseHeaders: Headers
  children: ReactNode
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
      if (!rendererTeardown && !installingTransform && !signal.aborted) {
        console.error(`Error in ${renderer}:`, error, info)
      }
    }

  try {
    if (typeof ReactDOMServer.renderToReadableStream === 'function') {
      const stream = await ReactDOMServer.renderToReadableStream(children, {
        signal,
        nonce: router.options.ssr?.nonce,
        progressiveChunkSize: Number.POSITIVE_INFINITY,
        onError: onError('renderToReadableStream'),
      })

      if (progressive) {
        if (signal.aborted) {
          rendererTeardown = true
          void stream.cancel(signal.reason).catch(noop)
          throw signal.reason
        }
        if (!router.serverSsr) {
          const error = createCleanupAbortError()
          rendererTeardown = true
          void stream.cancel(error).catch(noop)
          throw error
        }
        installingTransform = true
        let responseStream: ReadableStream<Uint8Array>
        try {
          responseStream = transformReadableStreamWithRouter(router, stream, {
            rendererSafePoint: 'script-close',
            signal,
            onAbort: () => {
              rendererTeardown = true
            },
          })
        } catch (error) {
          rendererTeardown = true
          if (!stream.locked) {
            void stream.cancel(error).catch(noop)
          }
          throw error
        } finally {
          installingTransform = false
        }
        return createSsrStreamResponse(
          router,
          new Response(responseStream, {
            status: getSsrStatus(router),
            headers: responseHeaders,
          }),
        )
      }

      // For held renders, keep the transform as the sole lifecycle
      // owner (request abort, single stream lifetime budget, external cleanup,
      // and hydration failures), while deferring the first React read until
      // stream.allReady settles so eager transform pulling does not flush
      // Suspense fallback templates or $RC patch scripts.
      const rendererAbort = new AbortController()
      let releaseRead: (() => void) | undefined
      const readReady = new Promise<void>((resolve) => {
        releaseRead = resolve
      })
      const abortReadable = (reason?: unknown) => {
        if (rendererTeardown) {
          return
        }
        rendererTeardown = true
        rendererAbort.abort(reason)
        releaseRead?.()
        releaseRead = undefined
      }

      let reactReader: ReadableStreamDefaultReader<Uint8Array> | undefined
      let streamCancelled = false
      let streamDone = false
      const deferredStream = new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            try {
              if (!reactReader) {
                await readReady
                if (rendererTeardown) {
                  return
                }
                reactReader = stream.getReader()
              }
              const reader = reactReader
              const { done, value } = await reader.read()
              if (rendererTeardown) {
                return
              }
              if (done) {
                streamDone = true
                if (reactReader === reader) {
                  reactReader = undefined
                  releaseReaderLock(reader)
                }
                controller.close()
              } else {
                controller.enqueue(value)
              }
            } catch (error) {
              if (reactReader) {
                const reader = reactReader
                reactReader = undefined
                releaseReaderLock(reader)
              }
              if (rendererTeardown) {
                return
              }
              throw error
            }
          },
          cancel(reason) {
            abortReadable(reason)
            if (reactReader) {
              const reader = reactReader
              reactReader = undefined
              streamCancelled = true
              const cancelled = reader.cancel(reason)
              releaseReaderLock(reader)
              return cancelled
            }
            if (!streamCancelled && !streamDone) {
              streamCancelled = true
              return stream.cancel(reason)
            }
            return undefined
          },
        },
        { highWaterMark: 0 },
      )

      let responseStream: ReadableStream<Uint8Array> | undefined
      try {
        if (signal.aborted) {
          throw signal.reason
        }
        if (!router.serverSsr) {
          throw createCleanupAbortError()
        }
        responseStream = transformReadableStreamWithRouter(
          router,
          deferredStream,
          {
            rendererSafePoint: 'script-close',
            signal,
            onAbort: abortReadable,
          },
        )
        await waitForRequest(stream.allReady, rendererAbort.signal)
        rendererAbort.signal.throwIfAborted()
        releaseRead?.()
        releaseRead = undefined
        return createSsrStreamResponse(
          router,
          new Response(responseStream, {
            status: getSsrStatus(router),
            headers: responseHeaders,
          }),
        )
      } catch (error) {
        abortReadable(error)
        void stream.allReady.catch(noop)
        if (responseStream) {
          void responseStream.cancel(error).catch(noop)
        } else if (!streamCancelled && !streamDone && !stream.locked) {
          streamCancelled = true
          void stream.cancel(error).catch(noop)
        }
        throw error
      }
    }

    if (typeof ReactDOMServer.renderToPipeableStream === 'function') {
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
        const responseStream = transformReadableStreamWithRouter(
          router,
          Readable.toWeb(reactAppPassthrough),
          {
            rendererSafePoint: 'script-close',
            signal,
            onAbort: abortPipeable,
          },
        )

        await waitForRequest(ready, rendererAbort.signal)
        rendererAbort.signal.throwIfAborted()
        pipeable.pipe(reactAppPassthrough)

        return createSsrStreamResponse(
          router,
          new Response(responseStream, {
            status: getSsrStatus(router),
            headers: responseHeaders,
          }),
        )
      } catch (error) {
        abortPipeable(error)
        throw error
      }
    }

    throw new Error(
      'No renderToReadableStream or renderToPipeableStream found in react-dom/server. Ensure you are using a version of react-dom that supports streaming.',
    )
  } catch (error) {
    router.serverSsr?.cleanup()
    throw error
  }
}
