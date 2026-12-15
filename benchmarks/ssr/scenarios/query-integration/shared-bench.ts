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

const scriptElementPattern = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi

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

  const scriptContents: Array<string> = []
  const htmlWithoutScripts = body.replace(
    scriptElementPattern,
    (_match, content: string) => {
      scriptContents.push(content)
      return ''
    },
  )
  const tsrScriptIndex = scriptContents.findIndex((content) =>
    content.includes('$_TSR'),
  )
  const boundaryScriptIndex = scriptContents.findIndex((content) =>
    content.includes('$tsr-stream-boundary'),
  )
  expect(tsrScriptIndex).toBeGreaterThan(-1)
  expect(boundaryScriptIndex).toBeGreaterThan(tsrScriptIndex)

  const initialHydrationScripts = scriptContents
    .slice(tsrScriptIndex, boundaryScriptIndex)
    .join('\n')
  const streamedRouterScripts = scriptContents
    .slice(boundaryScriptIndex + 1)
    .filter(
      (content) =>
        content.includes('$_TSR') || /\$R\[["']tsr["']\]/.test(content),
    )
    .join('\n')

  const summaryMarker = `query-summary-${id}`
  expect(htmlWithoutScripts).toContain(summaryMarker)
  expect(initialHydrationScripts).toContain('$_TSR.router=')
  expect(initialHydrationScripts).toContain(summaryMarker)

  const streamEndIndex = streamedRouterScripts.indexOf('$_TSR.e()')
  expect(streamEndIndex).toBeGreaterThan(-1)
  const streamedPayloadsBeforeEnd = streamedRouterScripts.slice(
    0,
    streamEndIndex,
  )
  const routerPayloadsBeforeEnd = `${initialHydrationScripts}\n${streamedPayloadsBeforeEnd}`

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
    const sectionMatches = [
      ...htmlWithoutScripts.matchAll(
        new RegExp(
          `<section\\b[^>]*\\bdata-section=["']${sectionIndex}["'][^>]*>([\\s\\S]*?)<\\/section\\s*>`,
          'gi',
        ),
      ),
    ]
    expect(sectionMatches).toHaveLength(1)

    const sectionHtml = sectionMatches[0]![1]!
    expect(sectionHtml).toContain(headingMarker)

    const articleIds = [
      ...sectionHtml.matchAll(
        /<article\b[^>]*\bdata-id=["']([^"']+)["'][^>]*>/gi,
      ),
    ].map((match) => match[1])
    const expectedArticleIds = Array.from(
      { length: sectionItemCount },
      (_, index) => `${id}:${sectionIndex}:${index}`,
    )
    expect(articleIds).toEqual(expectedArticleIds)

    const queryKeyMarker = JSON.stringify(['query-section', id, sectionIndex])
    const firstItemMarker = `${id}:${sectionIndex}:0:`
    const lastItemMarker = `${id}:${sectionIndex}:${sectionItemCount - 1}:`
    if (sectionIndex === 0) {
      // Loader-prefetched section 0 may settle into initial dehydration on a
      // cold route load or stream late once the lazy chunk is cached.
      expect(routerPayloadsBeforeEnd).toContain(headingMarker)
      expect(routerPayloadsBeforeEnd).toContain(firstItemMarker)
      expect(routerPayloadsBeforeEnd).toContain(lastItemMarker)
    } else {
      expect(initialHydrationScripts).not.toContain(queryKeyMarker)
      expect(initialHydrationScripts).not.toContain(headingMarker)
      expect(initialHydrationScripts).not.toContain(firstItemMarker)
      expect(initialHydrationScripts).not.toContain(lastItemMarker)
      expect(streamedPayloadsBeforeEnd).toContain(queryKeyMarker)
      expect(streamedPayloadsBeforeEnd).toContain(headingMarker)
      expect(streamedPayloadsBeforeEnd).toContain(firstItemMarker)
      expect(streamedPayloadsBeforeEnd).toContain(lastItemMarker)
    }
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
