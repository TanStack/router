import type { ServerMemoryWorkload } from './benchmark.ts'

export { retainedBench } from '../retained.ts'
export { memoryBenchHooks } from '../turn.ts'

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
  /** How many of the last responses are not read. */
  keepOpen?: number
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
  const {
    iterations = 10,
    keepOpen = 0,
    buildRequest,
    validateResponse,
  } = options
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

  return { iterations, keepOpen, buildRequest, random, validate }
}

/** Returns the responses that are still open. */
export async function runSequentialRequestLoop(
  handler: StartRequestHandler,
  options: RequestLoopOptions,
) {
  const { iterations, keepOpen, buildRequest, random, validate } =
    resolveRequestLoopOptions(options)
  const open: Array<Response> = []

  for (let index = 0; index < iterations; index++) {
    const request = buildRequest(random, index)
    const response = await handler.fetch(request)

    validate(response, request)

    if (index < iterations - keepOpen) {
      await drainResponse(response)
    } else {
      open.push(response)
    }
  }

  return open
}

/**
 * A workload for `retainedBench`. The server has answered most requests, but
 * the last clients still have to read their response.
 */
export function createRequestWorkload(
  name: string,
  handler: StartRequestHandler,
  options: RequestLoopOptions,
): ServerMemoryWorkload {
  let open: Array<Response> = []

  return {
    name,
    async run() {
      open = await runSequentialRequestLoop(handler, options)
    },
    async after() {
      await Promise.all(open.map(drainResponse))
      open = []
    },
  }
}

// Cancellation can leave deferred loaders and renderer teardown queued.
export async function settle() {
  for (let turn = 0; turn < 16; turn++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
}
