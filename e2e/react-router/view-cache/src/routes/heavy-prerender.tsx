import { createFileRoute } from '@tanstack/react-router'
import { HeavyGrid } from '../components'
import { count, useTrack } from '../telemetry'

export const Route = createFileRoute('/heavy-prerender')({
  loader: () => {
    count('loader:heavy-prerender')
  },
  viewCache: { enabled: true, prerender: true },
  component: Page,
})

function Page() {
  const mountNo = useTrack('heavy-prerender')
  return (
    <section data-testid="heavy-prerender">
      <h1>/heavy-prerender: viewCache.prerender = true (mount #{mountNo})</h1>
      <HeavyGrid nodes={1500} testId="heavy-prerender-grid" />
    </section>
  )
}
