import { describe, test } from 'vitest'
import {
  HYDRATION_SCRIPT_BOUNDARY_BYTES,
  HydrationScriptOutputState,
} from '../src/ssr/hydrationScripts'
import { transformReadableStreamWithRouter } from '../src/ssr/transformStreamWithRouter'
import type { HydrationScriptOutput } from '../src/ssr/hydrationScripts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const SHELL_BYTES = encoder.encode(
  `<!doctype html><html><head><title>App</title></head><body><script>window.$_TSR=1${decoder.decode(HYDRATION_SCRIPT_BOUNDARY_BYTES)}`,
)
const HTML_CHUNK_BYTES = encoder.encode(
  '<article class="post-item" data-id="12345"><h2>Streaming SSR</h2><p>Ordinary body text rendered during SSR while TanStack Router waits on an open deferred or query stream.</p><script>$RC("B:0","S:0")</script></article>'.repeat(
    32,
  ),
)
const SCRIPT_TERMINATED_CHUNK_BYTES = encoder.encode(
  '<article class="post-item" data-id="12345"><h2>Streaming SSR</h2><p>Ordinary body text rendered during SSR while TanStack Router waits on an open deferred or query stream.</p></article>'.repeat(
    32,
  ) + '<script>$RC("B:0","S:0")</script>',
)
const CLOSE_BYTES = encoder.encode('</body></html>')
const LATE_SCRIPT_TEXT =
  '<script>$_TSR.p(()=>"late");document.currentScript.remove()</script>'
const LATE_SCRIPT_BYTES = encoder.encode(LATE_SCRIPT_TEXT)

function createWaitingRouter(emitLateScriptAtChunk?: number) {
  let state: HydrationScriptOutputState = HydrationScriptOutputState.Waiting
  let listener: (() => void) | undefined
  let latePending = false
  let output: HydrationScriptOutput | undefined

  const hydrationScripts = {
    isInitialTaken: () => true,
    reserveFastPath: () =>
      state === HydrationScriptOutputState.Done && !latePending,
    liftBarrier: () => {},
    skipInitialTake: () => {},
    startSerializationTimeout: () => {},
    claimOutput: () => {
      output = {
        get state() {
          return state
        },
        get error() {
          return undefined
        },
        pullChunk() {
          latePending = false
          state = HydrationScriptOutputState.Waiting
          return LATE_SCRIPT_BYTES
        },
        subscribe(onChange: () => void) {
          listener = onChange
          return () => {
            if (listener === onChange) {
              listener = undefined
            }
          }
        },
      }
      return output
    },
  }

  const router = {
    options: {},
    serverSsr: {
      hydrationScripts,
      isSerializationFinished: () => state === HydrationScriptOutputState.Done,
      setRenderFinished: () => {
        state = HydrationScriptOutputState.Done
        listener?.()
      },
      onCleanup: () => () => {},
      cleanup: () => {
        state = HydrationScriptOutputState.Done
        listener = undefined
      },
    },
  }

  return {
    router,
    onChunk(chunkIndex: number) {
      if (emitLateScriptAtChunk === chunkIndex) {
        latePending = true
        state = HydrationScriptOutputState.Ready
        listener?.()
      }
    },
  }
}

async function runWaitingStream(
  chunkCount: number,
  emitLateScriptAtChunk?: number,
  chunkBytes: Uint8Array = HTML_CHUNK_BYTES,
  collectChunks = false,
) {
  const { router, onChunk } = createWaitingRouter(emitLateScriptAtChunk)
  let index = 0
  const input = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index === 0) {
        controller.enqueue(SHELL_BYTES)
      } else if (index <= chunkCount) {
        onChunk(index)
        controller.enqueue(chunkBytes)
      } else if (index === chunkCount + 1) {
        controller.enqueue(CLOSE_BYTES)
      } else {
        controller.close()
        return
      }
      index++
    },
  })

  const output = transformReadableStreamWithRouter(router as any, input, {
    rendererSafePoint: 'script-close',
  })
  const reader = output.getReader()
  let totalBytes = 0
  const chunks: Array<Uint8Array> | undefined = collectChunks ? [] : undefined
  for (;;) {
    const result = await reader.read()
    if (result.done) {
      return { totalBytes, chunks }
    }
    totalBytes += result.value.byteLength
    chunks?.push(result.value)
  }
}

const expected64k =
  SHELL_BYTES.byteLength +
  10 * HTML_CHUNK_BYTES.byteLength +
  CLOSE_BYTES.byteLength
if ((await runWaitingStream(10)).totalBytes !== expected64k) {
  throw new Error('Waiting fast-path benchmark produced unexpected byte count')
}
{
  const transition = await runWaitingStream(10, 5, HTML_CHUNK_BYTES, true)
  if (transition.totalBytes !== expected64k + LATE_SCRIPT_BYTES.byteLength) {
    throw new Error('Waiting-to-ready benchmark produced unexpected byte count')
  }
  const html = transition.chunks!.map((chunk) => decoder.decode(chunk)).join('')
  const lateIndex = html.indexOf(LATE_SCRIPT_TEXT)
  const closeIndex = html.lastIndexOf('</body></html>')
  const trailingStart = lateIndex + LATE_SCRIPT_TEXT.length
  if (
    lateIndex <= 0 ||
    !html.slice(0, lateIndex).endsWith('</script>') ||
    trailingStart >= closeIndex ||
    !html.slice(trailingStart, closeIndex).includes('</article>')
  ) {
    throw new Error(
      'Waiting-to-ready benchmark did not insert the late script after an interior </script> before trailing content',
    )
  }
}
{
  const expectedScriptTerminated =
    SHELL_BYTES.byteLength +
    10 * SCRIPT_TERMINATED_CHUNK_BYTES.byteLength +
    CLOSE_BYTES.byteLength
  if (
    (await runWaitingStream(10, undefined, SCRIPT_TERMINATED_CHUNK_BYTES))
      .totalBytes !== expectedScriptTerminated
  ) {
    throw new Error(
      'Script-terminated waiting benchmark produced unexpected byte count',
    )
  }
}

let benchmarkSink = 0

describe('transformReadableStreamWithRouter waiting fast path (Uint8Array Web Stream)', () => {
  test('64 KiB HTML while waiting with zero late scripts', async ({
    bench,
  }) => {
    await bench('64 KiB waiting (0 late scripts)', async () => {
      benchmarkSink = (await runWaitingStream(10)).totalBytes
    }).run()
  })

  test('256 KiB HTML while waiting with zero late scripts', async ({
    bench,
  }) => {
    await bench('256 KiB waiting (0 late scripts)', async () => {
      benchmarkSink = (await runWaitingStream(38)).totalBytes
    }).run()
  })

  test('64 KiB </script>-terminated chunks while waiting with zero late scripts', async ({
    bench,
  }) => {
    await bench('64 KiB </script>-terminated waiting', async () => {
      benchmarkSink = (
        await runWaitingStream(10, undefined, SCRIPT_TERMINATED_CHUNK_BYTES)
      ).totalBytes
    }).run()
  })

  test('64 KiB HTML transitioning waiting -> ready -> waiting mid-stream', async ({
    bench,
  }) => {
    await bench('64 KiB waiting -> ready mid-stream', async () => {
      benchmarkSink = (await runWaitingStream(10, 5)).totalBytes
    }).run()
  })
})

export { benchmarkSink }
