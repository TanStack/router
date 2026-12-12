import { expect } from 'vitest'
import {
  prefetchedItemCount,
  sectionItemCount,
  sectionTurnDelays,
} from './shared-data'
import { randomSegment, runRequestLoop } from '../../bench-utils'
import type { StartRequestHandler } from '../../bench-utils'

export type { StartRequestHandler }

const benchmarkSeed = 0xdecafbad

export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const requestInit = {
  method: 'GET',
  headers: {
    accept: 'text/html',
    'user-agent': CHROME_UA,
  },
} satisfies RequestInit

function buildQueryStreamingRequest(random: () => number) {
  return new Request(
    `http://localhost/query-stream/${randomSegment(random)}`,
    requestInit,
  )
}

function buildQueryPrefetchedRequest(random: () => number) {
  return new Request(
    `http://localhost/query-prefetched/${randomSegment(random)}`,
    requestInit,
  )
}

function getMarkerIndexes(body: string, marker: string) {
  const indexes: Array<number> = []
  let index = body.indexOf(marker)

  while (index !== -1) {
    indexes.push(index)
    index = body.indexOf(marker, index + marker.length)
  }

  return indexes
}

export async function assertQueryStreamingSanity(handler: StartRequestHandler) {
  const id = 'sanity-query-stream'
  const response = await handler.fetch(
    new Request(`http://localhost/query-stream/${id}`, requestInit),
  )
  const body = await response.text()
  const tsrIndex = body.indexOf('$_TSR')

  expect(response.status).toBe(200)
  expect(tsrIndex).toBeGreaterThan(-1)
  expect(body.trimEnd().endsWith('</body></html>')).toBe(true)

  const summaryMarker = `query-summary-${id}`
  expect(body).toContain(summaryMarker)
  expect(body.slice(tsrIndex)).toContain(summaryMarker)

  let previousLoadingIndex = -1
  for (
    let sectionIndex = 0;
    sectionIndex < sectionTurnDelays.length;
    sectionIndex++
  ) {
    const loadingIndexes = getMarkerIndexes(
      body,
      `loading-section-${sectionIndex}`,
    )
    expect(loadingIndexes).toHaveLength(1)
    expect(loadingIndexes[0]!).toBeGreaterThan(previousLoadingIndex)
    previousLoadingIndex = loadingIndexes[0]!

    const headingMarker = `query-section-${sectionIndex}-${id}`
    expect(body).toContain(headingMarker)
    expect(body.slice(tsrIndex)).toContain(headingMarker)
    expect(body).toContain(`${id}:${sectionIndex}:0:`)
    expect(body).toContain(`${id}:${sectionIndex}:${sectionItemCount - 1}:`)
  }

  expect(tsrIndex).toBeGreaterThan(previousLoadingIndex)
}

export async function assertQueryPrefetchedSanity(
  handler: StartRequestHandler,
) {
  const id = 'sanity-query-prefetched'
  const response = await handler.fetch(
    new Request(`http://localhost/query-prefetched/${id}`, requestInit),
  )
  const body = await response.text()
  const tsrIndex = body.indexOf('$_TSR')

  expect(response.status).toBe(200)
  expect(tsrIndex).toBeGreaterThan(-1)
  expect(body.trimEnd().endsWith('</body></html>')).toBe(true)

  const htmlBeforeScripts = body.slice(0, tsrIndex)
  const hydrationTail = body.slice(tsrIndex)
  const summaryMarker = `query-summary-${id}`
  const sectionMarker = `query-section-0-${id}`

  expect(htmlBeforeScripts).toContain(summaryMarker)
  expect(htmlBeforeScripts).toContain(sectionMarker)
  expect(htmlBeforeScripts).toContain(`${id}:0:0:`)
  expect(htmlBeforeScripts).toContain(`${id}:0:${prefetchedItemCount - 1}:`)
  expect(hydrationTail).toContain(summaryMarker)
  expect(hydrationTail).toContain(sectionMarker)
}

export const benchOptions = {
  warmupIterations: 100,
  time: 10_000,
  throws: true,
}

export function runQueryStreamingLoop(handler: StartRequestHandler) {
  return runRequestLoop(handler, {
    seed: benchmarkSeed,
    concurrency: 16,
    totalRequests: 16,
    buildRequest: buildQueryStreamingRequest,
  })
}

export function runQueryPrefetchedLoop(handler: StartRequestHandler) {
  return runRequestLoop(handler, {
    seed: benchmarkSeed,
    concurrency: 16,
    totalRequests: 16,
    buildRequest: buildQueryPrefetchedRequest,
  })
}
