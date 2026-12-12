import { PassThrough, Readable } from 'node:stream'
import ReactDOMServer from 'react-dom/server'
import { isbot } from 'isbot'
import {
  DEFAULT_STREAM_LIFETIME_MS,
  createSsrStreamResponse,
  getSsrStatus,
  transformReadableStreamWithRouter,
  waitForRequest,
} from '@tanstack/router-core/ssr/server'
import type { AnyRouter } from '@tanstack/router-core'
import type { ReactNode } from 'react'

async function waitForReadableStreamAllReady(
  serverSsr: AnyRouter['serverSsr'],
  stream: ReactDOMServer.ReactDOMServerReadableStream,
  signal: AbortSignal,
  onTeardown: () => void,
) {
  const waitAbort = new AbortController()
  let settled = false
  let lifetimeTimer: ReturnType<typeof setTimeout> | undefined
  let activeStream: ReactDOMServer.ReactDOMServerReadableStream | undefined =
    stream

  const disarm = () => {
    if (lifetimeTimer !== undefined) {
      clearTimeout(lifetimeTimer)
      lifetimeTimer = undefined
    }
    signal.removeEventListener('abort', onSignalAbort)
    activeStream = undefined
  }

  const teardown = (reason: unknown) => {
    if (settled) {
      return
    }
    settled = true
    const streamToCancel = activeStream
    disarm()
    onTeardown()
    // Fire-and-forget cancellation so a stuck underlying source cannot block
    // abort or lifetime teardown; stream.cancel() leaves stream.locked false.
    if (streamToCancel) {
      void streamToCancel.cancel(reason).catch(() => {})
    }
    waitAbort.abort(reason)
    serverSsr?.cleanup()
  }

  const onSignalAbort = () => teardown(signal.reason)

  if (signal.aborted) {
    void stream.allReady.catch(() => {})
    teardown(signal.reason)
    throw signal.reason
  }

  serverSsr?.onCleanup(() => {
    if (!settled) {
      const error = new Error(
        'SSR stream transform aborted by router SSR cleanup',
      )
      error.name = 'AbortError'
      teardown(error)
    }
  })
  if (settled) {
    void stream.allReady.catch(() => {})
    throw waitAbort.signal.reason
  }

  signal.addEventListener('abort', onSignalAbort, { once: true })
  const timer = setTimeout(() => {
    if (settled) {
      return
    }
    const error = new Error('Stream lifetime exceeded')
    console.warn(
      `SSR stream transform exceeded maximum lifetime (${DEFAULT_STREAM_LIFETIME_MS}ms), forcing cleanup`,
    )
    teardown(error)
  }, DEFAULT_STREAM_LIFETIME_MS)
  ;(timer as typeof timer & { unref?: () => void }).unref?.()
  lifetimeTimer = timer

  try {
    await waitForRequest(stream.allReady, waitAbort.signal)
  } catch (error) {
    teardown(error)
    throw error
  } finally {
    settled = true
    disarm()
  }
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
  const initialServerSsr = router.serverSsr
  let rendererTeardown = false
  const bot = isbot(request.headers.get('User-Agent'))
  const onError =
    (
      renderer: string,
    ): ReactDOMServer.RenderToPipeableStreamOptions['onError'] =>
    (error, info) => {
      if (!rendererTeardown && !signal.aborted) {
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
      // Await stream.allReady before creating the router transform for bots:
      // transformReadableStreamWithRouter eagerly pulls from the readable
      // stream, which starts React flowing and flushes Suspense fallbacks plus
      // $RC patch scripts instead of inlined HTML.
      if (bot) {
        await waitForReadableStreamAllReady(
          router.serverSsr ?? initialServerSsr,
          stream,
          signal,
          () => {
            rendererTeardown = true
          },
        )
      }
      const responseStream = transformReadableStreamWithRouter(router, stream, {
        rendererSafePoint: 'script-close',
        signal,
        onAbort: () => {
          rendererTeardown = true
        },
      })
      return createSsrStreamResponse(
        router,
        new Response(responseStream, {
          status: getSsrStatus(router),
          headers: responseHeaders,
        }),
      )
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
          ...(bot
            ? { onAllReady: resolveReady }
            : { onShellReady: resolveReady }),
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
