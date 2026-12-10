import { createFileRoute } from '@tanstack/react-router'
import { HeavyGrid } from '../components'
import { count, useTrack } from '../telemetry'

export const Route = createFileRoute('/no-prerender')({
  activity: { prerender: false },
  loader: () => {
    count('loader:no-prerender')
  },
  component: Page,
})

function Page() {
  const mountNo = useTrack('no-prerender')
  return (
    <section data-testid="no-prerender">
      <h1>/no-prerender: activity.prerender = false (mount #{mountNo})</h1>
      <HeavyGrid nodes={1500} testId="no-prerender-grid" />
    </section>
  )
}
