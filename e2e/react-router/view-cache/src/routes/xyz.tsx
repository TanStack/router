import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/xyz')({ component: Xyz })

function Xyz() {
  const mountNo = useTrack('xyz')
  return (
    <section data-testid="xyz">
      <h1>/xyz (mount #{mountNo})</h1>
    </section>
  )
}
