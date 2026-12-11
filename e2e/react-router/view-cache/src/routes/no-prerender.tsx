import { createFileRoute } from '@tanstack/react-router'
import { HeavyGrid } from '../components'
import { count, useTrack } from '../telemetry'

export const Route = createFileRoute('/no-prerender')({
  loader: () => {
    count('loader:no-prerender')
  },
  viewCache: { prerender: false },
  component: Page,
})

function Page() {
  const mountNo = useTrack('no-prerender')
  return (
    <section data-testid="no-prerender">
      <h1>/no-prerender: viewCache.prerender = false (mount #{mountNo})</h1>
      <HeavyGrid nodes={1500} testId="no-prerender-grid" />
    </section>
  )
}
