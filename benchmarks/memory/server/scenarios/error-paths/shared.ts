import {
  createDeterministicRandom,
  randomSegment,
  runConcurrentRequestBatch,
  runSequentialRequestLoop,
} from '#memory-server/bench-utils'
import type { StartRequestHandler } from '#memory-server/bench-utils'

export type { StartRequestHandler }

type Framework = 'react' | 'solid' | 'vue'

const errorPathsIterations = 18
const redirectSeed = 0xdecafbad
const notFoundSeed = 0xdecafb0d
const errorSeed = 0xdecafbed
const unmatchedSeed = 0xdecaf00d
const redirectStatus = 302
const notFoundStatus = 404
const errorStatus = 500
// Module-level so each error-path bench keeps advancing across runner invocations.
const redirectRandom = createDeterministicRandom(redirectSeed)
const notFoundRandom = createDeterministicRandom(notFoundSeed)
const errorRandom = createDeterministicRandom(errorSeed)
const unmatchedRandom = createDeterministicRandom(unmatchedSeed)
let redirectCounter = 0
let notFoundCounter = 0
let errorCounter = 0
let unmatchedCounter = 0

const requestInit = {
  method: 'GET',
  headers: {
    accept: 'text/html',
  },
} satisfies RequestInit

function buildRedirectRequest(random: () => number) {
  const id = `${(redirectCounter++).toString(36)}-${randomSegment(random)}`

  return new Request(`http://localhost/from/${id}`, requestInit)
}

function buildNotFoundRequest(random: () => number) {
  const id = `${(notFoundCounter++).toString(36)}-${randomSegment(random)}`

  return new Request(`http://localhost/missing/${id}`, requestInit)
}

function buildErrorRequest(random: () => number) {
  const id = `${(errorCounter++).toString(36)}-${randomSegment(random)}`

  return new Request(`http://localhost/boom/${id}`, requestInit)
}

function buildUnmatchedRequest(random: () => number) {
  const id = `${(unmatchedCounter++).toString(36)}-${randomSegment(random)}`

  return new Request(`http://localhost/nope/${id}`, requestInit)
}

function getRequestId(request: Request) {
  const id = new URL(request.url).pathname.split('/').pop()

  if (!id) {
    throw new Error(`Expected request id in ${request.url}`)
  }

  return id
}

function validateRedirectResponse(response: Response, request: Request) {
  if (response.status !== redirectStatus) {
    throw new Error(
      `Expected status ${redirectStatus} for ${request.url}, got ${response.status}`,
    )
  }

  const id = getRequestId(request)
  const location = response.headers.get('location')

  if (location !== `/target/${id}`) {
    throw new Error(`Expected redirect location /target/${id}, got ${location}`)
  }
}

function validateNotFoundResponse(response: Response, request: Request) {
  if (response.status !== notFoundStatus) {
    throw new Error(
      `Expected status ${notFoundStatus} for ${request.url}, got ${response.status}`,
    )
  }
}

function validateErrorResponse(response: Response, request: Request) {
  if (response.status !== errorStatus) {
    throw new Error(
      `Expected status ${errorStatus} for ${request.url}, got ${response.status}`,
    )
  }
}

async function assertStatusSanity(
  handler: StartRequestHandler,
  path: string,
  validateResponse: (response: Response, request: Request) => void,
) {
  const request = new Request(`http://localhost${path}`, requestInit)
  const response = await handler.fetch(request)
  validateResponse(response, request)
  await response.text()
}

export function createWorkloadGroup(
  framework: Framework,
  handler: StartRequestHandler,
) {
  // Keep redirects concurrent: sequential batches amplified small differences
  // in the native allocations still outstanding at the peak.
  const runRedirect = async () =>
    runConcurrentRequestBatch(handler, {
      random: redirectRandom,
      iterations: errorPathsIterations,
      buildRequest: buildRedirectRequest,
      validateResponse: validateRedirectResponse,
    })

  const runNotFound = async () =>
    runSequentialRequestLoop(handler, {
      random: notFoundRandom,
      iterations: errorPathsIterations,
      buildRequest: buildNotFoundRequest,
      validateResponse: validateNotFoundResponse,
    })

  const runError = async () =>
    runSequentialRequestLoop(handler, {
      random: errorRandom,
      iterations: errorPathsIterations,
      buildRequest: buildErrorRequest,
      validateResponse: validateErrorResponse,
    })

  const runUnmatched = async () =>
    runSequentialRequestLoop(handler, {
      random: unmatchedRandom,
      iterations: errorPathsIterations,
      buildRequest: buildUnmatchedRequest,
      validateResponse: validateNotFoundResponse,
    })

  // A Vitest worker must not warm other routes or renderers before its own case.
  const workloads = [
    {
      name: `mem server error-paths redirect (${framework})`,
      sanity: () =>
        assertStatusSanity(
          handler,
          '/from/sanity-redirect',
          validateRedirectResponse,
        ),
      run: runRedirect,
    },
    {
      name: `mem server error-paths not-found (${framework})`,
      sanity: () =>
        assertStatusSanity(
          handler,
          '/missing/sanity-missing',
          validateNotFoundResponse,
        ),
      run: runNotFound,
    },
    {
      name: `mem server error-paths error (${framework})`,
      sanity: () =>
        assertStatusSanity(
          handler,
          '/boom/sanity-error',
          validateErrorResponse,
        ),
      run: runError,
    },
    {
      name: `mem server error-paths unmatched (${framework})`,
      sanity: () =>
        assertStatusSanity(
          handler,
          '/nope/sanity-unmatched',
          validateNotFoundResponse,
        ),
      run: runUnmatched,
    },
  ]

  return {
    workloads,
    async sanity() {
      for (const workload of workloads) {
        await workload.sanity()
      }
    },
  }
}
