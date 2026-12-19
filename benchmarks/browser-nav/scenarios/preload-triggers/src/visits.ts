import { hover } from '@tanstack/react-router/triggers'
import { bench, delay } from '../../shared/bench-client.ts'
import type { SplitVisit } from '../../shared/bench-client.ts'
import type { LoaderFnContext } from '@tanstack/react-router'

const visits = new Map<string, Array<SplitVisit>>()
let premature: Error | undefined

export function enter(id: string) {
  const queue = visits.get(id) ?? []
  queue.push({ hover: performance.now(), calls: 0, chunk: '', source: 'click' })
  visits.set(id, queue)
}

// Start the synthetic wait at click, not hover: Playwright's actionability
// wait varies and must not shorten the work left for navigation.
function afterClick(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    addEventListener(
      'click',
      () => {
        signal.removeEventListener('abort', abort)
        resolve(delay(40, signal))
      },
      { capture: true, once: true, signal },
    )
  })
}

export function load(
  context: Pick<
    LoaderFnContext,
    'location' | 'abortController' | 'preload' | 'preloadTrigger'
  >,
  chunk: string,
) {
  const id = context.location.pathname.slice(1)
  const visit = visits.get(id)?.at(-1)
  if (!visit || (context.preloadTrigger && context.preloadTrigger !== hover)) {
    // A rejected preload may be swallowed and retried on hover.
    premature ??= new Error(
      `${id}: loader ran before pointer entry or with an unexpected trigger`,
    )
    throw premature
  }
  visit.calls++
  visit.chunk = chunk
  visit.source = !context.preload
    ? 'click'
    : context.preloadTrigger === hover
      ? 'hover'
      : 'intent'
  const signal = context.abortController.signal
  return bench.loader(
    () =>
      id === 'd' && context.preload ? afterClick(signal) : delay(140, signal),
    context,
  )
}

export function nextVisit(id: string) {
  if (premature) {
    throw premature
  }
  return visits.get(id)?.shift()
}
