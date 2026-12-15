import { describe, expect, it } from 'vitest'
import {
  buildRequestSequences,
  createRequestLoop,
  runRequestLoop,
} from './bench-utils'
import { makeLevelData } from './scenarios/loaders/shared-data'
import { assertQueryStreamingSanity } from './scenarios/query-integration/shared-bench'
import {
  makeSectionPayload,
  makeSummaryPayload,
  sectionItemCount,
  sectionTurnDelays,
} from './scenarios/query-integration/shared-data'
import { makeBigPayload } from './scenarios/streaming/shared-data'
import type { StartRequestHandler } from './bench-utils'

it('creates distinct loader rows per level and page', () => {
  const first = makeLevelData('8k4ro5-c', 5)
  const second = makeLevelData('8klzmz-c', 5)
  const next = makeLevelData('8k4ro5-c', 6)
  const rows = [...first.items, ...second.items, ...next.items]

  expect(new Set(rows.map((item) => item.id)).size).toBe(150)
  expect(first.items[0]!.name).toBe('8k4ro5-c:5:item-0')
  expect(makeLevelData('8k4ro5-c', 5).items[0]).not.toBe(first.items[0])
})

it('streams a full, deterministic set of request-local chunks', () => {
  const payload = makeBigPayload('first')
  const other = makeBigPayload('second')
  const repeat = makeBigPayload('first')

  expect(repeat).toEqual(payload)
  expect(repeat.chunks[0]).not.toBe(payload.chunks[0])
  for (const [id, data] of [
    ['first', payload],
    ['second', other],
  ] as const) {
    expect(data.label).toBe(`slow-big-${id}`)
    expect(data.chunks).toHaveLength(96)
    for (const [index, chunk] of data.chunks.entries()) {
      const prefix = `${id}:${index}:`
      expect(chunk.index).toBe(index)
      expect(chunk.value.startsWith(prefix)).toBe(true)
      expect(chunk.value).toHaveLength(prefix.length + 192)
    }
  }
})

it('creates fresh, deterministic query-integration payloads with fixed token lengths', () => {
  const firstSummary = makeSummaryPayload('first')
  const secondSummary = makeSummaryPayload('second')
  const repeatSummary = makeSummaryPayload('first')
  const summaryPrefix = 'TanStack Start and TanStack Query SSR snapshot '

  expect(repeatSummary).toEqual(firstSummary)
  expect(repeatSummary).not.toBe(firstSummary)
  expect(firstSummary.title).toBe('query-summary-first')
  expect(secondSummary.title).toBe('query-summary-second')
  expect(firstSummary.subtitle.startsWith(summaryPrefix)).toBe(true)
  expect(firstSummary.subtitle).toHaveLength(summaryPrefix.length + 24)

  const payload = makeSectionPayload('first', 1)
  const other = makeSectionPayload('second', 1)
  const repeat = makeSectionPayload('first', 1)

  expect(repeat).toEqual(payload)
  expect(repeat).not.toBe(payload)
  expect(repeat.items).not.toBe(payload.items)
  expect(repeat.items[0]).not.toBe(payload.items[0])
  expect(other.heading).toBe('query-section-1-second')
  for (const [id, data] of [
    ['first', payload],
    ['second', other],
  ] as const) {
    expect(data.sectionIndex).toBe(1)
    expect(data.heading).toBe(`query-section-1-${id}`)
    expect(data.items).toHaveLength(sectionItemCount)
    for (const [index, item] of data.items.entries()) {
      const itemId = `${id}:1:${index}`
      const titlePrefix = `Item 1-${index} `
      const summaryItemPrefix = `${itemId}:`
      expect(item.index).toBe(index)
      expect(item.id).toBe(itemId)
      expect(item.title.startsWith(titlePrefix)).toBe(true)
      expect(item.title).toHaveLength(titlePrefix.length + 18)
      expect(item.summary.startsWith(summaryItemPrefix)).toBe(true)
      expect(item.summary).toHaveLength(summaryItemPrefix.length + 72)
    }
  }
})

function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

describe('runRequestLoop', () => {
  it('prepares fresh, identical POST bodies outside each handler sample', async () => {
    const bodies: Array<string> = []
    let built = 0
    let validated = 0
    let drained = 0
    const loop = createRequestLoop(
      {
        async fetch(request) {
          bodies.push(await request.text())
          return new Response(
            new ReadableStream(
              {
                pull(controller) {
                  drained++
                  controller.close()
                },
              },
              { highWaterMark: 0 },
            ),
            { status: 201 },
          )
        },
      },
      {
        seed: 123,
        concurrency: 2,
        totalRequests: 4,
        buildRequest(random, index) {
          built++
          return new Request('http://localhost/upload', {
            method: 'POST',
            body: `${index}:${random()}`,
          })
        },
        validateResponse(response) {
          expect(response.status).toBe(201)
          validated++
        },
      },
    )

    for (const count of [4, 8]) {
      loop.beforeEach()
      expect(built).toBe(count)
      expect(bodies).toHaveLength(count - 4)
      await loop.run()
      expect(built).toBe(count)
      expect(validated).toBe(count)
      expect(drained).toBe(count)
    }
    expect(bodies.slice(4).sort()).toEqual(bodies.slice(0, 4).sort())
  })

  it('caps fixed concurrency and waits for every streaming body', async () => {
    const concurrency = 4
    const totalRequests = 20
    const firstWaveStarted = deferred()
    let builtRequests = 0
    let executedRequests = 0
    let validatedResponses = 0
    let finishedBodies = 0
    let inFlightRequests = 0
    let maximumInFlightRequests = 0

    const handler: StartRequestHandler = {
      fetch() {
        expect(builtRequests).toBe(totalRequests)
        executedRequests += 1
        inFlightRequests += 1
        maximumInFlightRequests = Math.max(
          maximumInFlightRequests,
          inFlightRequests,
        )

        if (inFlightRequests === concurrency) {
          firstWaveStarted.resolve()
        }

        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            await firstWaveStarted.promise
            controller.enqueue(new Uint8Array([1]))
            controller.close()
            finishedBodies += 1
            inFlightRequests -= 1
          },
        })

        return new Response(body)
      },
    }

    await runRequestLoop(handler, {
      seed: 123,
      concurrency,
      totalRequests,
      buildRequest: (_random, index) => {
        builtRequests += 1
        return new Request(`http://localhost/request/${index}`)
      },
      validateResponse: () => {
        validatedResponses += 1
      },
    })

    expect(builtRequests).toBe(totalRequests)
    expect(executedRequests).toBe(totalRequests)
    expect(validatedResponses).toBe(totalRequests)
    expect(maximumInFlightRequests).toBe(concurrency)
    expect(inFlightRequests).toBe(0)
    expect(finishedBodies).toBe(totalRequests)
  })

  it('builds identical predetermined worker sequences from identical seeds', () => {
    const buildSequences = (seed: number) =>
      buildRequestSequences({
        seed,
        concurrency: 4,
        totalRequests: 12,
        buildRequest: (random, index) =>
          new Request(
            `http://localhost/request/${index}?value=${random().toString(36)}`,
          ),
      }).map((requests) => requests.map((request) => request.url))

    const first = buildSequences(456)
    const second = buildSequences(456)

    expect(second).toEqual(first)
    expect(first.map((requests) => requests.map(requestIndex))).toEqual([
      [0, 4, 8],
      [1, 5, 9],
      [2, 6, 10],
      [3, 7, 11],
    ])
  })

  it('drains every started body before reporting a worker failure', async () => {
    const concurrency = 4
    const firstWaveStarted = deferred()
    let executedRequests = 0
    let finishedBodies = 0
    let inFlightRequests = 0

    const handler: StartRequestHandler = {
      fetch(request) {
        executedRequests += 1
        inFlightRequests += 1
        if (inFlightRequests === concurrency) {
          firstWaveStarted.resolve()
        }

        const body = new ReadableStream<Uint8Array>({
          async start(controller) {
            await firstWaveStarted.promise
            controller.close()
            finishedBodies += 1
            inFlightRequests -= 1
          },
        })

        return new Response(body, {
          status: request.url.endsWith('/0') ? 500 : 200,
        })
      },
    }

    await expect(
      runRequestLoop(handler, {
        seed: 789,
        concurrency,
        totalRequests: 12,
        buildRequest: (_random, index) =>
          new Request(`http://localhost/request/${index}`),
      }),
    ).rejects.toThrow('non-200 status 500')

    expect(finishedBodies).toBe(executedRequests)
    expect(inFlightRequests).toBe(0)
  })
})

function requestIndex(url: string) {
  return Number(new URL(url).pathname.split('/').at(-1))
}

describe('assertQueryStreamingSanity', () => {
  const id = 'sanity-query-stream'
  const summary = makeSummaryPayload(id)

  function makeHandler(options?: {
    renderSections?: boolean
    skipSection1Item?: number
    initialQueryKeys?: Array<number>
    initialSections?: Array<number>
    streamedQueryKeys?: Array<number>
    streamedSections?: Array<number>
    externalHydrationSections?: Array<number>
    coalesceStreamed?: boolean
    includeBoundary?: boolean
    includeStreamEnd?: boolean
    streamEndBeforePayloads?: boolean
  }): StartRequestHandler {
    const renderSections = options?.renderSections ?? true
    const initialQueryKeys = options?.initialQueryKeys ?? [0]
    const initialSections = options?.initialSections ?? []
    const streamedQueryKeys = options?.streamedQueryKeys ?? [1, 2]
    const streamedSections = options?.streamedSections ?? [0, 1, 2]
    const externalHydrationSections = options?.externalHydrationSections ?? []
    const includeBoundary = options?.includeBoundary ?? true
    const includeStreamEnd = options?.includeStreamEnd ?? true
    const sections = renderSections
      ? sectionTurnDelays
          .map((_, sectionIndex) => {
            const payload = makeSectionPayload(
              id,
              sectionIndex,
              sectionItemCount,
            )
            const skipItem =
              sectionIndex === 1 ? options?.skipSection1Item : undefined
            const articles = payload.items
              .filter((item) => item.index !== skipItem)
              .map(
                (item) =>
                  `<article class="query-item" data-id="${item.id}"><p>${item.summary}</p></article>`,
              )
              .join('')
            return `<section data-section="${sectionIndex}"><h2>${payload.heading}</h2>${articles}</section>`
          })
          .join('')
      : ''
    const initialPayload = {
      summary,
      initialQueries: initialQueryKeys.map((sectionIndex) => ({
        queryKey: ['query-section', id, sectionIndex],
      })),
      ...(initialSections.length > 0
        ? {
            sections: initialSections.map((sectionIndex) =>
              makeSectionPayload(id, sectionIndex, sectionItemCount),
            ),
          }
        : {}),
    }
    const streamedRecords = [
      ...streamedQueryKeys.map(
        (sectionIndex) =>
          `$R["tsr"][0].next(${JSON.stringify([{ queryKey: ['query-section', id, sectionIndex] }])})`,
      ),
      ...streamedSections.map(
        (sectionIndex) =>
          `$R["tsr"][${sectionIndex + 1}].r(${JSON.stringify(makeSectionPayload(id, sectionIndex, sectionItemCount))})`,
      ),
    ]
    const orderedRouterRecords = options?.streamEndBeforePayloads
      ? [...(includeStreamEnd ? ['$_TSR.e()'] : []), ...streamedRecords]
      : [...streamedRecords, ...(includeStreamEnd ? ['$_TSR.e()'] : [])]
    const routerScripts = options?.coalesceStreamed
      ? `<script>${orderedRouterRecords.join(';')}</script>`
      : orderedRouterRecords
          .map((record) => `<script>${record}</script>`)
          .join('')
    const externalScripts = externalHydrationSections
      .map(
        (sectionIndex) =>
          `<script>_$HY.r["section-${sectionIndex}"](${JSON.stringify({
            queryKey: ['query-section', id, sectionIndex],
            data: makeSectionPayload(id, sectionIndex, sectionItemCount),
          })})</script>`,
      )
      .join('')
    const html = [
      `<!doctype html><html><body><h1>${summary.title}</h1>`,
      ...sectionTurnDelays.map((_, index) => `<p>loading-section-${index}</p>`),
      `<script>self.$_TSR.router=${JSON.stringify(initialPayload)}</script>`,
      ...(includeBoundary ? ['<script>/*$tsr-stream-boundary*/</script>'] : []),
      sections,
      externalScripts,
      routerScripts,
      '</body></html>',
    ].join('')

    return {
      fetch: () => new Response(html, { status: 200 }),
    }
  }

  it('accepts late-streamed sections and rejects missing rendered articles', async () => {
    await assertQueryStreamingSanity(makeHandler())
    await assertQueryStreamingSanity(makeHandler({ coalesceStreamed: true }))
    await assertQueryStreamingSanity(
      makeHandler({ initialSections: [0], streamedSections: [1, 2] }),
    )
    await expect(
      assertQueryStreamingSanity(makeHandler({ renderSections: false })),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(makeHandler({ skipSection1Item: 40 })),
    ).rejects.toThrow()
  })

  it('rejects missing streamed router payloads, premature completion, and non-router scripts', async () => {
    await expect(
      assertQueryStreamingSanity(makeHandler({ streamedSections: [1, 2] })),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(makeHandler({ streamedSections: [0, 1] })),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(makeHandler({ includeStreamEnd: false })),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(
        makeHandler({ streamEndBeforePayloads: true }),
      ),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(
        makeHandler({
          streamedQueryKeys: [],
          streamedSections: [],
          externalHydrationSections: [0, 1, 2],
        }),
      ),
    ).rejects.toThrow()
  })

  it('rejects initial-only payloads and empty query streams', async () => {
    await expect(
      assertQueryStreamingSanity(
        makeHandler({
          initialQueryKeys: [0, 1, 2],
          streamedQueryKeys: [],
        }),
      ),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(
        makeHandler({
          initialQueryKeys: [0, 1, 2],
          initialSections: [0, 1, 2],
          streamedQueryKeys: [],
          streamedSections: [],
        }),
      ),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(
        makeHandler({
          initialQueryKeys: [0, 1, 2],
          initialSections: [0, 1, 2],
          streamedQueryKeys: [],
          streamedSections: [],
          includeBoundary: false,
        }),
      ),
    ).rejects.toThrow()
  })
})
