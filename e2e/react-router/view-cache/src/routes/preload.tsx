import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { telemetry, useTelemetryVersion } from '../telemetry'
import type { PreloadOption } from '@tanstack/react-router'

export const Route = createFileRoute('/preload')({ component: PreloadMatrix })

const topRows: Array<[id: string, preload: PreloadOption | undefined]> = [
  ['default', undefined],
  ['intent', 'intent'],
  ['prerender-intent', { prerender: 'intent' }],
  ['prerender-render', { prerender: 'render' }],
  ['pointerdown', 'pointerdown'],
  ['split-intent-pointerdown', { data: 'intent', prerender: 'pointerdown' }],
  ['disabled', false],
]

const viewportRows: Array<[id: string, preload: PreloadOption]> = [
  ['viewport', 'viewport'],
  ['split-viewport-intent', { data: 'viewport', prerender: 'intent' }],
  ['split-viewport-none', { data: 'viewport', prerender: false }],
]

function Status({ id }: { id: string }) {
  useTelemetryVersion()
  return (
    <span data-testid={`status-${id}`}>
      loads: {telemetry.counts[`loader:target:${id}`] ?? 0} · mounts:{' '}
      {telemetry.mounts[`target:${id}`] ?? 0}
    </span>
  )
}

function Row({ id, preload }: { id: string; preload?: PreloadOption }) {
  return (
    <li>
      <Link to="/targets/$id" params={{ id }} preload={preload}>
        Target {id}
      </Link>{' '}
      <code>preload={JSON.stringify(preload) ?? '(defaultPreload)'}</code>{' '}
      <Status id={id} />
    </li>
  )
}

function PreloadMatrix() {
  const router = useRouter()
  return (
    <section>
      <h1>Link preload / prerender matrix</h1>
      <ul>
        {topRows.map(([id, preload]) => (
          <Row key={id} id={id} preload={preload} />
        ))}
        <li>
          {/* A link prerender trigger would decide, so the route's
              `prerender: true` is checked with a call that sets none. */}
          <button
            onClick={() => router.preloadRoute({ to: '/heavy-prerender' })}
          >
            Preload route prerender: true
          </button>{' '}
          <Link to="/heavy-prerender" preload={false}>
            Route prerender: true
          </Link>
        </li>
        <li>
          <button onClick={() => router.preloadRoute({ to: '/no-prerender' })}>
            Preload route prerender: false
          </button>
        </li>
        <li>
          <Link to="/no-prerender" preload={{ prerender: 'intent' }}>
            Route prerender: false, link prerender: intent
          </Link>
        </li>
        <li>
          <Link to="/checkout" preload={{ prerender: 'intent' }}>
            Route viewCache: false
          </Link>
        </li>
        <li>
          {/* Without a `prerender` option, `viewCachePrerender()` decides. */}
          <button
            onClick={() =>
              router.preloadRoute({
                to: '/targets/$id',
                params: { id: 'call-default' },
              })
            }
          >
            router.preloadRoute()
          </button>{' '}
          <Status id="call-default" />
        </li>
        <li>
          <button
            onClick={() =>
              router.preloadRoute({
                to: '/targets/$id',
                params: { id: 'programmatic' },
                prerender: true,
              })
            }
          >
            router.preloadRoute(&#123; prerender: true &#125;)
          </button>{' '}
          <Status id="programmatic" />
        </li>
      </ul>
      <div className="spacer">Scroll down for viewport-triggered links ↓</div>
      <ul>
        {viewportRows.map(([id, preload]) => (
          <Row key={id} id={id} preload={preload} />
        ))}
      </ul>
    </section>
  )
}
