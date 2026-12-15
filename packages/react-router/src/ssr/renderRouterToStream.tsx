import { PassThrough, Readable } from 'node:stream'
import ReactDOMServer from 'react-dom/server'
import { isbot } from 'isbot'
import {
  createSsrStreamResponse,
  getSsrStatus,
  transformReadableStreamWithRouter,
  waitForRequest,
} from '@tanstack/router-core/ssr/server'
import type { AnyRouter } from '@tanstack/router-core'
import type { ReactNode } from 'react'

type ExitCapableStorage = {
  exit?: <T>(callback: () => T) => T
}

const START_STORAGE_KEY = Symbol.for('tanstack-start:start-storage-context')
const EVENT_STORAGE_KEY = Symbol.for('tanstack-start:event-storage')

const noop = () => {}

function suppressPromiseRejection(promise: PromiseLike<unknown> | undefined) {
  if (promise === undefined) {
    return
  }
  // Resolve user thenables in the originating request context before attaching
  // the detached noop catch outside TanStack Start's AsyncLocalStorage stores.
  const resolved = Promise.resolve(promise)
  const globals = globalThis as Record<symbol, ExitCapableStorage | undefined>
  const startStorage = globals[START_STORAGE_KEY]
  const eventStorage = globals[EVENT_STORAGE_KEY]
  const attach = () => {
    void resolved.catch(noop)
  }
  const withoutEvent = () => {
    if (typeof eventStorage?.exit === 'function') {
      eventStorage.exit(attach)
    } else {
      attach()
    }
  }
  if (typeof startStorage?.exit === 'function') {
    startStorage.exit(withoutEvent)
  } else {
    withoutEvent()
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
      let waitingForReady = bot
      let aborted = false
      let abortReason: unknown
      let readySettled = false
      let wakeReady: (() => void) | undefined
      const wake = () => {
        const fn = wakeReady
        wakeReady = undefined
        fn?.()
      }
      let allReady: Promise<void> | undefined
      let transformCalled = false
      let responseStream: ReadableStream<Uint8Array> | undefined
      try {
        if (bot) {
          allReady = stream.allReady
        }
        if (signal.aborted) {
          throw signal.reason
        }
        if (initialServerSsr && !router.serverSsr) {
          const error = new Error(
            'SSR stream transform aborted by router SSR cleanup',
          )
          error.name = 'AbortError'
          throw error
        }
        transformCalled = true
        responseStream = transformReadableStreamWithRouter(router, stream, {
          rendererSafePoint: 'script-close',
          signal,
          // Gate upstream pulls on stream.allReady for bots so the transform
          // owns readiness observation, abort, lifetime, external cleanup, and
          // hydration failures without starting React flowing early.
          ...(bot
            ? {
                ready: allReady,
                onReady: () => {
                  readySettled = true
                  wake()
                },
              }
            : undefined),
          onAbort: (reason) => {
            rendererTeardown = true
            if (waitingForReady && !aborted) {
              aborted = true
              abortReason = reason
              wake()
            }
          },
        })
        if (bot) {
          if (!readySettled && !aborted) {
            await new Promise<void>((resolve) => {
              wakeReady = resolve
            })
          }
          waitingForReady = false
          if (aborted) {
            const reason = abortReason
            abortReason = undefined
            throw reason
          }
        }
      } catch (error) {
        waitingForReady = false
        abortReason = undefined
        rendererTeardown = true
        if (!transformCalled) {
          suppressPromiseRejection(allReady)
        }
        if (responseStream) {
          void responseStream.cancel(error).catch(noop)
        } else if (!stream.locked) {
          void stream.cancel(error).catch(noop)
        }
        throw error
      }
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
