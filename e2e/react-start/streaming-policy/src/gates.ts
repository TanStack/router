import { createIsomorphicFn } from '@tanstack/react-start'
import { sourceMarker } from '../../../streaming-ssr-fixtures'

export const gates = new Map<
  string,
  { events: Array<string>; release: () => void }
>()

export const loadDeferred = createIsomorphicFn()
  .server((id: string) => {
    return new Promise<string>((resolve) => {
      function release() {
        clearTimeout(timer)
        gates.delete(id)
        resolve(`${sourceMarker()}:${id}`)
      }
      // A disconnected test must not strand the server or the loader.
      const timer = setTimeout(release, 15_000)
      gates.set(id, { events: ['loader'], release })
    })
  })
  .client((id) => Promise.resolve(`${sourceMarker()}:${id}`))

export const record = createIsomorphicFn().server(
  (id: string, event: string) => {
    gates.get(id)?.events.push(event)
  },
)
