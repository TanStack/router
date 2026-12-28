import { isMemoryInstrumented, memoryBenchHooks } from '../turn.ts'

export { memoryBenchHooks }

// CodSpeed collects before measurement but not between warmup batches.
export function isolatedBatchHooks() {
  return memoryBenchHooks(
    isMemoryInstrumented() ? { before: () => global.gc!() } : undefined,
  )
}

// Loading the app fills V8's string table with strings that die right away. If
// the GC before the measured call is the first to drop them, V8 can shrink the
// table inside that call, which adds 1 MiB to the peak.
export function gcBeforeWarmupHooks() {
  let pending = isMemoryInstrumented()

  return memoryBenchHooks({
    before() {
      if (pending) {
        pending = false
        global.gc!()
      }
    },
  })
}

export interface StartRequestHandler {
  fetch: (request: Request) => Promise<Response> | Response
}

type RequestLoopRandomOptions =
  | {
      seed: number
      random?: never
    }
  | {
      random: () => number
      seed?: never
    }

export type RequestLoopOptions = RequestLoopRandomOptions & {
  iterations?: number
  buildRequest: (random: () => number, index: number) => Request
  validateResponse?: (response: Response, request: Request) => void
}

export const memoryBenchOptions = {
  iterations: 1,
  warmupIterations: 1,
  time: 0,
  warmupTime: 0,
  throws: true,
}

export function createDeterministicRandom(seed: number) {
  let state = seed >>> 0

  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

export function randomSegment(random: () => number) {
  return Math.floor(random() * 1_000_000_000).toString(36)
}

export async function drainResponse(response: Response) {
  const reader = response.body?.getReader()

  if (!reader) {
    return
  }

  try {
    for (;;) {
      const result = await reader.read()

      if (result.done) {
        break
      }
    }
  } finally {
    reader.releaseLock()
  }
}

function resolveRequestLoopOptions(options: RequestLoopOptions) {
  const { iterations = 10, buildRequest, validateResponse } = options
  const random =
    options.seed !== undefined
      ? createDeterministicRandom(options.seed)
      : options.random
  const validate =
    validateResponse ??
    ((response: Response, request: Request) => {
      if (response.status !== 200) {
        throw new Error(
          `Request failed with non-200 status ${response.status} (${request.url})`,
        )
      }
    })

  return { iterations, buildRequest, random, validate }
}

export async function runSequentialRequestLoop(
  handler: StartRequestHandler,
  options: RequestLoopOptions,
) {
  const { iterations, buildRequest, random, validate } =
    resolveRequestLoopOptions(options)

  for (let index = 0; index < iterations; index++) {
    const request = buildRequest(random, index)
    const response = await handler.fetch(request)

    validate(response, request)

    await drainResponse(response)
  }
}

export async function runConcurrentRequestBatch(
  handler: StartRequestHandler,
  options: RequestLoopOptions,
) {
  const { iterations, buildRequest, random, validate } =
    resolveRequestLoopOptions(options)
  const requests = Array.from({ length: iterations }, (_, index) =>
    buildRequest(random, index),
  )
  const responses = await Promise.all(
    requests.map((request) => handler.fetch(request)),
  )

  for (let index = 0; index < iterations; index++) {
    validate(responses[index]!, requests[index]!)
    await drainResponse(responses[index]!)
  }
}

// Cancellation can leave deferred loaders and renderer teardown queued.
export async function settle() {
  for (let turn = 0; turn < 16; turn++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
}
