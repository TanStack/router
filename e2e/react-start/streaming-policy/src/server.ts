import {
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'
import { createServerEntry } from '@tanstack/react-start/server-entry'
import { gates, record } from './gates'

const handle = createStartHandler({
  handler: defaultStreamHandler,
  ssr: {
    streaming: ({ request, matches }) => {
      if (request.headers.has('x-fail-policy')) {
        throw new Error('Expected the document policy to be bypassed')
      }
      const page = matches.find((match) => match.routeId === '/page/$mode/$id')
      if (page?.loaderData) {
        const { id, streaming, deferred } = page.loaderData
        if (page.params.mode === 'reject') {
          // Cross an event loop turn before serialization observes the rejection.
          return new Promise<typeof streaming>((resolve) => {
            setImmediate(() => resolve(streaming))
          })
        }
        record(id, 'policy')
        if (request.headers.has('x-pause-policy')) {
          return deferred.then(() => streaming)
        }
        return streaming
      }
      return undefined
    },
  },
})

export default createServerEntry({
  fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/gate/')) {
      const gate = gates.get(pathname.slice('/gate/'.length))
      if (!gate) {
        return new Response(null, { status: 404 })
      }
      if (request.method === 'POST') {
        gate.release()
        return new Response(null, { status: 204 })
      }
      return new Response(gate.events.join(' '))
    }

    const override = request.headers.get('x-render-override')
    if (override !== null) {
      return handle(request, {
        ssr: { streaming: { render: override === 'true' } },
      })
    }
    return handle(request)
  },
})
