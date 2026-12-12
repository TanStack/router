import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/foo/bar')({ component: Foo })

function Foo() {
  const mountNo = useTrack('foo-bar')
  return (
    <div className="card" data-testid="foo-bar">
      <h2>/foo/bar (mount #{mountNo})</h2>
    </div>
  )
}
