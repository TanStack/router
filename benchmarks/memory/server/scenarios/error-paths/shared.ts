import {
  createDeterministicRandom,
  createRequestWorkload,
  randomSegment,
} from '#memory-server/bench-utils'
import type { StartRequestHandler } from '#memory-server/bench-utils'

export type { StartRequestHandler }

type Framework = 'react' | 'solid' | 'vue'

const pages = { iterations: 40, keepOpen: 8 }
// A redirect keeps little memory, so the result needs more of them.
const redirects = { iterations: 200, keepOpen: 40 }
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
  request: Request,
  validateResponse: (response: Response, request: Request) => void,
) {
  const response = await handler.fetch(request)
  validateResponse(response, request)
  await response.text()
}

async function assertErrorPathsSanity(handler: StartRequestHandler) {
  await assertStatusSanity(
    handler,
    new Request('http://localhost/from/sanity-redirect', requestInit),
    validateRedirectResponse,
  )
  await assertStatusSanity(
    handler,
    new Request('http://localhost/missing/sanity-missing', requestInit),
    validateNotFoundResponse,
  )
  await assertStatusSanity(
    handler,
    new Request('http://localhost/boom/sanity-error', requestInit),
    validateErrorResponse,
  )
  await assertStatusSanity(
    handler,
    new Request('http://localhost/nope/sanity-unmatched', requestInit),
    validateNotFoundResponse,
  )
}

export function createWorkloadGroup(
  framework: Framework,
  handler: StartRequestHandler,
) {
  const workload = (
    name: string,
    counts: typeof pages,
    random: () => number,
    buildRequest: (random: () => number) => Request,
    validateResponse: (response: Response, request: Request) => void,
  ) =>
    createRequestWorkload(
      `retained server error-paths ${name} (${framework})`,
      handler,
      {
        ...counts,
        random,
        buildRequest,
        validateResponse,
      },
    )

  return {
    sanity: () => assertErrorPathsSanity(handler),
    workloads: [
      workload(
        'redirect',
        redirects,
        redirectRandom,
        buildRedirectRequest,
        validateRedirectResponse,
      ),
      workload(
        'not-found',
        pages,
        notFoundRandom,
        buildNotFoundRequest,
        validateNotFoundResponse,
      ),
      workload(
        'error',
        pages,
        errorRandom,
        buildErrorRequest,
        validateErrorResponse,
      ),
      workload(
        'unmatched',
        pages,
        unmatchedRandom,
        buildUnmatchedRequest,
        validateNotFoundResponse,
      ),
    ],
  }
}
