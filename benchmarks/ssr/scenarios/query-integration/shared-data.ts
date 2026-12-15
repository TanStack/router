export interface QuerySummary {
  id: string
  title: string
  subtitle: string
}

export interface QuerySectionItem {
  index: number
  id: string
  title: string
  summary: string
  tag: string
}

export interface QuerySectionPayload {
  sectionIndex: number
  heading: string
  items: Array<QuerySectionItem>
}

interface QuerySectionItemTemplate {
  title: string
  bodyToken: string
  tag: string
}

const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
const tags = ['ssr', 'streaming', 'query', 'hydration', 'cache', 'router']

export const sectionTurnDelays = [2, 4, 6] as const
export const sectionItemCount = 80
export const prefetchedItemCount = 80

const summaryTokenLength = 24
const titleTokenLength = 18
const bodyTokenLength = 72

function makeTemplate(prefix: string, length: number) {
  return prefix.padEnd(length, alphabet).slice(0, length)
}

const summaryToken = makeTemplate('summary', summaryTokenLength)

function createSectionItemTemplate(
  sectionIndex: number,
  index: number,
): QuerySectionItemTemplate {
  const key = `${sectionIndex.toString(36)}x${index.toString(36)}x`
  const titleToken = makeTemplate(key, titleTokenLength)
  const bodyToken = makeTemplate(key, bodyTokenLength)

  return {
    title: `Item ${sectionIndex}-${index} ${titleToken}`,
    bodyToken,
    tag: tags[(sectionIndex + index) % tags.length]!,
  }
}

const maxPrecomputedItemCount = Math.max(sectionItemCount, prefetchedItemCount)
const sectionItemTemplates = sectionTurnDelays.map((_, sectionIndex) =>
  Array.from({ length: maxPrecomputedItemCount }, (_, index) =>
    createSectionItemTemplate(sectionIndex, index),
  ),
)

export function waitTurns(turns: number) {
  // Yield counted event-loop turns so streamed queries stagger deterministically
  // without coupling concurrent requests to wall-clock timers.
  return new Promise<void>((resolve) => {
    let remaining = turns
    const step = () => {
      remaining -= 1
      if (remaining <= 0) {
        resolve()
      } else {
        setImmediate(step)
      }
    }
    setImmediate(step)
  })
}

export function makeSummaryPayload(id: string): QuerySummary {
  return {
    id,
    title: `query-summary-${id}`,
    subtitle: `TanStack Start and TanStack Query SSR snapshot ${summaryToken}`,
  }
}

export function makeSectionPayload(
  id: string,
  sectionIndex: number,
  itemCount = sectionItemCount,
): QuerySectionPayload {
  const templates = sectionItemTemplates[sectionIndex]
  const items = new Array<QuerySectionItem>(itemCount)

  for (let index = 0; index < itemCount; index++) {
    const template =
      templates?.[index] ?? createSectionItemTemplate(sectionIndex, index)
    const itemId = `${id}:${sectionIndex}:${index}`

    items[index] = {
      index,
      id: itemId,
      title: template.title,
      summary: `${itemId}:${template.bodyToken}`,
      tag: template.tag,
    }
  }

  return {
    sectionIndex,
    heading: `query-section-${sectionIndex}-${id}`,
    items,
  }
}

export function makeSummaryQueryConfig(id: string) {
  return {
    queryKey: ['query-summary', id] as const,
    queryFn: () => Promise.resolve(makeSummaryPayload(id)),
    staleTime: Infinity,
  }
}

export function makeStreamSectionQueryConfig(
  id: string,
  sectionIndex: 0 | 1 | 2,
) {
  return {
    queryKey: ['query-section', id, sectionIndex] as const,
    queryFn: async () => {
      await waitTurns(sectionTurnDelays[sectionIndex])
      return makeSectionPayload(id, sectionIndex, sectionItemCount)
    },
    staleTime: Infinity,
  }
}

export function makePrefetchedSectionQueryConfig(id: string) {
  return {
    queryKey: ['query-prefetched', id] as const,
    queryFn: () =>
      Promise.resolve(makeSectionPayload(id, 0, prefetchedItemCount)),
    staleTime: Infinity,
  }
}
