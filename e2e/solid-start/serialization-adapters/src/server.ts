import {
  createStartHandler,
  defaultRenderHandler,
  defaultStreamHandler,
  defineHandlerCallback,
} from '@tanstack/solid-start/server'
import { createServerEntry } from '@tanstack/solid-start/server-entry'

const handler = createStartHandler(
  defineHandlerCallback((ctx) =>
    new URL(ctx.request.url).searchParams.get('render') === 'string'
      ? defaultRenderHandler(ctx)
      : defaultStreamHandler(ctx),
  ),
)

export default createServerEntry({
  fetch(request, opts) {
    return handler(request, opts)
  },
})
