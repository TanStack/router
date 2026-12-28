import { describe, test } from 'vitest'
import {
  HYDRATION_SCRIPT_BOUNDARY_BYTES,
  HydrationScriptOutputState,
} from '../src/ssr/hydrationScripts'
import { transformReadableStreamWithRouter } from '../src/ssr/transformStreamWithRouter'
import type { HydrationScriptOutput } from '../src/ssr/hydrationScripts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const SHELL_TEXT = `<!doctype html><html><head><title>App</title></head><body><script>window.$_TSR=1${decoder.decode(HYDRATION_SCRIPT_BOUNDARY_BYTES)}`
const SHELL_BYTES = encoder.encode(SHELL_TEXT)
const FRAMEWORK_PATCH_TEXT = '<script>$RC("B:0","S:0")</script>'
const HTML_CHUNK_TEXT =
  `<article class="post-item" data-id="12345"><h2>Streaming SSR</h2><p>Ordinary body text rendered during SSR while TanStack Router waits on an open deferred or query stream.</p>${FRAMEWORK_PATCH_TEXT}</article>`.repeat(
    32,
  )
const HTML_CHUNK_BYTES = encoder.encode(HTML_CHUNK_TEXT)
const HTML_CHUNKS_10 = Array.from({ length: 10 }, () =>
  HTML_CHUNK_BYTES.slice(),
)
const HTML_CHUNKS_38 = Array.from({ length: 38 }, () =>
  HTML_CHUNK_BYTES.slice(),
)
const SCRIPT_TERMINATED_CHUNK_TEXT =
  '<article class="post-item" data-id="12345"><h2>Streaming SSR</h2><p>Ordinary body text rendered during SSR while TanStack Router waits on an open deferred or query stream.</p></article>'.repeat(
    32,
  ) + FRAMEWORK_PATCH_TEXT
const SCRIPT_TERMINATED_CHUNK_BYTES = encoder.encode(
  SCRIPT_TERMINATED_CHUNK_TEXT,
)
const SCRIPT_TERMINATED_CHUNKS_10 = Array.from({ length: 10 }, () =>
  SCRIPT_TERMINATED_CHUNK_BYTES.slice(),
)
const CLOSE_TEXT = '</body></html>'
const CLOSE_BYTES = encoder.encode(CLOSE_TEXT)
const SPLIT_PATCH_CHUNKS = Array.from({ length: 64 }, () => [
  encoder.encode('<script>applyPatch()</'),
  encoder.encode('script>'),
]).flat()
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
  bodyChunks: ReadonlyArray<Uint8Array>,
  emitLateScriptAtChunk?: number,
  collectChunks = false,
) {
  const { router, onChunk } = createWaitingRouter(emitLateScriptAtChunk)
  let index = 0
  const input = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index === 0) {
        controller.enqueue(SHELL_BYTES)
      } else if (index <= bodyChunks.length) {
        onChunk(index)
        controller.enqueue(bodyChunks[index - 1]!)
      } else if (index === bodyChunks.length + 1) {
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

function decodeChunks(chunks: ReadonlyArray<Uint8Array>, totalBytes: number) {
  const combined = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return decoder.decode(combined)
}

const expected64kText = SHELL_TEXT + HTML_CHUNK_TEXT.repeat(10) + CLOSE_TEXT
const expected64k =
  SHELL_BYTES.byteLength +
  10 * HTML_CHUNK_BYTES.byteLength +
  CLOSE_BYTES.byteLength
{
  const split = await runWaitingStream(SPLIT_PATCH_CHUNKS, undefined, true)
  if (
    decodeChunks(split.chunks!, split.totalBytes) !==
    SHELL_TEXT + '<script>applyPatch()</script>'.repeat(64) + CLOSE_TEXT
  ) {
    throw new Error('Split patch benchmark produced unexpected output')
  }
}
{
  const waiting = await runWaitingStream(HTML_CHUNKS_10, undefined, true)
  if (
    waiting.totalBytes !== expected64k ||
    decodeChunks(waiting.chunks!, waiting.totalBytes) !== expected64kText
  ) {
    throw new Error('Waiting fast-path benchmark produced unexpected output')
  }
}
{
  const transition = await runWaitingStream(HTML_CHUNKS_10, 5, true)
  if (transition.totalBytes !== expected64k + LATE_SCRIPT_BYTES.byteLength) {
    throw new Error('Waiting-to-ready benchmark produced unexpected byte count')
  }
  const html = decodeChunks(transition.chunks!, transition.totalBytes)
  const lateIndex = html.indexOf(LATE_SCRIPT_TEXT)
  const trailingStart = lateIndex + LATE_SCRIPT_TEXT.length
  if (
    lateIndex < SHELL_TEXT.length ||
    html.slice(0, lateIndex) + html.slice(trailingStart) !== expected64kText ||
    !html.slice(0, lateIndex).endsWith(FRAMEWORK_PATCH_TEXT) ||
    !html.startsWith('</article>', trailingStart)
  ) {
    throw new Error(
      'Waiting-to-ready benchmark did not insert the late script immediately between the framework patch </script> and </article>',
    )
  }
}
{
  const expectedScriptTerminatedText =
    SHELL_TEXT + SCRIPT_TERMINATED_CHUNK_TEXT.repeat(10) + CLOSE_TEXT
  const expectedScriptTerminated =
    SHELL_BYTES.byteLength +
    10 * SCRIPT_TERMINATED_CHUNK_BYTES.byteLength +
    CLOSE_BYTES.byteLength
  const scriptTerminated = await runWaitingStream(
    SCRIPT_TERMINATED_CHUNKS_10,
    undefined,
    true,
  )
  if (
    scriptTerminated.totalBytes !== expectedScriptTerminated ||
    decodeChunks(scriptTerminated.chunks!, scriptTerminated.totalBytes) !==
      expectedScriptTerminatedText
  ) {
    throw new Error(
      'Script-terminated waiting benchmark produced unexpected output',
    )
  }
}

let benchmarkSink = 0

describe('transformReadableStreamWithRouter waiting fast path (Uint8Array Web Stream)', () => {
  test('split closing tags while waiting', async ({ bench }) => {
    await bench('64 React patch closes split after </', async () => {
      benchmarkSink = (await runWaitingStream(SPLIT_PATCH_CHUNKS)).totalBytes
    }).run()
  })

  test('64 KiB HTML while waiting with zero late scripts', async ({
    bench,
  }) => {
    await bench('64 KiB waiting (0 late scripts)', async () => {
      benchmarkSink = (await runWaitingStream(HTML_CHUNKS_10)).totalBytes
    }).run()
  })

  test('256 KiB HTML while waiting with zero late scripts', async ({
    bench,
  }) => {
    await bench('256 KiB waiting (0 late scripts)', async () => {
      benchmarkSink = (await runWaitingStream(HTML_CHUNKS_38)).totalBytes
    }).run()
  })

  test('64 KiB </script>-terminated chunks while waiting with zero late scripts', async ({
    bench,
  }) => {
    await bench('64 KiB </script>-terminated waiting', async () => {
      benchmarkSink = (await runWaitingStream(SCRIPT_TERMINATED_CHUNKS_10))
        .totalBytes
    }).run()
  })

  test('64 KiB HTML transitioning waiting -> ready -> waiting mid-stream', async ({
    bench,
  }) => {
    await bench('64 KiB waiting -> ready mid-stream', async () => {
      benchmarkSink = (await runWaitingStream(HTML_CHUNKS_10, 5)).totalBytes
    }).run()
  })
})

export { benchmarkSink }
