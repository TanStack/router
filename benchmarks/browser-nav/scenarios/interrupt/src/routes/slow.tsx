import { createFileRoute } from '@tanstack/react-router'
import { bench, delay } from '../../../shared/bench-client.ts'
import { RoutePage } from '../../../shared/Marker.tsx'

export const Route = createFileRoute('/slow')({
  loader: (context) =>
    // A 200 ms fetch that honors the abort signal, like fetch(url, { signal }).
    bench.loader(() => delay(200, context.abortController.signal), context),
  component: Page,
})

function Page() {
  const { nonce } = Route.useLoaderData()
  return <RoutePage id="slow" nonce={nonce} />
}
