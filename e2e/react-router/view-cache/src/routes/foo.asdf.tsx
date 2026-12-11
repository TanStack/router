import { createFileRoute } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/foo/asdf')({ component: Foo })

function Foo() {
  const mountNo = useTrack('foo-asdf')
  return (
    <div className="card" data-testid="foo-asdf">
      <h2>/foo/asdf (mount #{mountNo})</h2>
    </div>
  )
}
