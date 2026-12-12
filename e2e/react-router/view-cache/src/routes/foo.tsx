import { Outlet, createFileRoute } from '@tanstack/react-router'
import { Counter } from '../components'
import { count, useTrack } from '../telemetry'

export const Route = createFileRoute('/foo')({ component: FooLayout })

function FooLayout() {
  const mountNo = useTrack('foo-layout')
  return (
    <section data-testid="foo-layout">
      <h1>Foo layout (mount #{mountNo})</h1>
      <div className="card">
        <label>
          Layout input <input aria-label="Layout input" />
        </label>{' '}
        <Counter testId="foo-counter" />
      </div>
      <div className="scroll-box" data-testid="foo-scroll">
        {Array.from({ length: 50 }, (_, i) => (
          <p key={i}>row {i}</p>
        ))}
      </div>
      <iframe
        title="Layout iframe"
        srcDoc="<p>iframe content</p>"
        height={40}
        onLoad={() => count('foo-iframe-load')}
      />
      <Outlet />
    </section>
  )
}
