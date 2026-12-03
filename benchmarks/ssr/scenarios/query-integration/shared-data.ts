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

const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'
const tags = ['ssr', 'streaming', 'query', 'hydration', 'cache', 'router']

export const sectionTurnDelays = [2, 4, 6] as const
export const sectionItemCount = 80
export const prefetchedItemCount = 80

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

function hashId(value: string) {
  let state = 2166136261

  for (let index = 0; index < value.length; index++) {
    state ^= value.charCodeAt(index)
    state = Math.imul(state, 16777619) >>> 0
  }

  return state || 1
}

function nextState(state: number) {
  return (state * 1664525 + 1013904223) >>> 0
}

function makeToken(seed: number, length: number) {
  let state = seed
  let value = ''

  for (let index = 0; index < length; index++) {
    state = nextState(state)
    value += alphabet[state % alphabet.length]
  }

  return { state, value }
}

export function makeSummaryPayload(id: string): QuerySummary {
  const token = makeToken(hashId(`summary:${id}`), 24)
  return {
    id,
    title: `query-summary-${id}`,
    subtitle: `TanStack Start and TanStack Query SSR snapshot ${token.value}`,
  }
}

export function makeSectionPayload(
  id: string,
  sectionIndex: number,
  itemCount = sectionItemCount,
): QuerySectionPayload {
  let state = hashId(`section:${id}:${sectionIndex}`)
  const items: Array<QuerySectionItem> = []

  for (let index = 0; index < itemCount; index++) {
    const titleToken = makeToken(state + index, 18)
    const bodyToken = makeToken(titleToken.state + 7, 72)
    state = bodyToken.state
    const tag = tags[state % tags.length]!

    items.push({
      index,
      id: `${id}:${sectionIndex}:${index}`,
      title: `Item ${sectionIndex}-${index} ${titleToken.value}`,
      summary: `${id}:${sectionIndex}:${index}:${bodyToken.value}`,
      tag,
    })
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
