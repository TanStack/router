import { describe, expect, it } from 'vitest'
import { buildRequestSequences, runRequestLoop } from './bench-utils'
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

function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

describe('runRequestLoop', () => {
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
    hydrateSections?: Array<number>
  }): StartRequestHandler {
    const renderSections = options?.renderSections ?? true
    const hydrateSections = options?.hydrateSections ?? [0, 1, 2]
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
    const hydrationScripts = hydrateSections
      .map((sectionIndex) =>
        JSON.stringify(makeSectionPayload(id, sectionIndex, sectionItemCount)),
      )
      .map((json) => `<script>self.$_TSR.p(${json})</script>`)
      .join('')
    const html = [
      `<!doctype html><html><body><h1>${summary.title}</h1>`,
      ...sectionTurnDelays.map(
        (_, index) => `<p>loading-section-${index}</p>`,
      ),
      `<script>self.$_TSR=${JSON.stringify({ summary })}</script>`,
      sections,
      hydrationScripts,
      '</body></html>',
    ].join('')

    return {
      fetch: () => new Response(html, { status: 200 }),
    }
  }

  it('accepts late-streamed sections and rejects missing rendered articles', async () => {
    await assertQueryStreamingSanity(makeHandler())
    await expect(
      assertQueryStreamingSanity(makeHandler({ renderSections: false })),
    ).rejects.toThrow()
    await expect(
      assertQueryStreamingSanity(makeHandler({ skipSection1Item: 40 })),
    ).rejects.toThrow()
  })

  it('rejects missing hydration scripts even when sections render after $_TSR', async () => {
    await expect(
      assertQueryStreamingSanity(makeHandler({ hydrateSections: [0, 1] })),
    ).rejects.toThrow()
  })
})
