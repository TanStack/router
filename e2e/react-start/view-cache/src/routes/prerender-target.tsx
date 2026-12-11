import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/prerender-target')({
  component: Target,
})

function Target() {
  useTrack('prerender-target')
  return (
    <section data-testid="prerender-target">
      <h1>Prerender target</h1>
    </section>
  )
}
