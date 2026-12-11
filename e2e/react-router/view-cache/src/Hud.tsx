import { useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { nextSample, telemetry, useTelemetryVersion } from './telemetry'
import {
  switchVariant,
  variant,
  variantDescriptions,
  variants,
} from './variant'
import type { NavSample } from './telemetry'

const median = (values: Array<number>) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

const sum = (record: Record<string, number>) =>
  Object.values(record).reduce((a, b) => a + b, 0)

/** Live telemetry and manual A/B benchmark panel. */
export function Hud() {
  useTelemetryVersion()
  const router = useRouter()
  const [open, setOpen] = useState(true)
  const [target, setTarget] = useState('1500')
  const [loop, setLoop] = useState<string>()
  const last = telemetry.navs.at(-1)

  async function runLoop() {
    const samples: Array<NavSample> = []
    for (let i = 0; i < 10; i++) {
      setLoop(`running ${i + 1}/10…`)
      const sample = nextSample()
      await (target === 'dashboard'
        ? router.navigate({ to: '/expensive' })
        : router.navigate({ to: '/heavy', search: { nodes: Number(target) } }))
      samples.push(await sample)
      const back = nextSample()
      await router.navigate({ to: '/xyz' })
      await back
    }
    const result =
      target === 'dashboard'
        ? `median click→ready /xyz → /expensive: ${median(samples.map((s) => s.readyMs ?? s.paintMs)).toFixed(1)} ms (${variant})`
        : `median click→paint /xyz → /heavy?nodes=${target}: ${median(samples.map((s) => s.paintMs)).toFixed(1)} ms (${variant})`
    console.info(`[TanStack Router view cache] ${result}`)
    setLoop(result)
  }

  if (!open) {
    return (
      <button className="hud" onClick={() => setOpen(true)}>
        Show HUD
      </button>
    )
  }

  return (
    <aside className="hud" aria-label="Telemetry HUD" data-testid="hud">
      <div>
        <strong>Variant:</strong>{' '}
        <select
          aria-label="Variant"
          value={variant}
          onChange={(e) => switchVariant(e.target.value as typeof variant)}
        >
          {variants.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>{' '}
        <span data-testid="variant">{variant}</span> —{' '}
        {variantDescriptions[variant]}{' '}
        <button onClick={() => setOpen(false)}>hide</button>
      </div>
      <div>
        last: {last ? `${last.paintMs.toFixed(1)} ms click→paint` : '—'} ·
        commit {last ? `${last.commitMs.toFixed(1)} ms` : '—'} · mounts{' '}
        {sum(telemetry.mounts)} · effects {sum(telemetry.effects)} · DOM{' '}
        {last?.domNodes ?? '—'} · L1 entries {router._cache.size}
      </div>
      <div>
        A/B loop target{' '}
        <select
          aria-label="Benchmark target"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          {['500', '1500', '5000'].map((n) => (
            <option key={n} value={n}>
              /heavy {n} nodes
            </option>
          ))}
          <option value="dashboard">/expensive dashboard</option>
        </select>{' '}
        <button onClick={runLoop}>Run A/B nav loop</button>{' '}
        <span data-testid="loop-result">{loop}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>navigation</th>
            <th>paint</th>
            <th>ready</th>
            <th>commit</th>
            <th>mounts</th>
            <th>effects</th>
            <th>DOM</th>
            <th>cache</th>
          </tr>
        </thead>
        <tbody>
          {telemetry.navs
            .slice(-8)
            .reverse()
            .map((s, i) => (
              <tr key={telemetry.navs.length - i}>
                <td>
                  {s.from} → {s.to}
                </td>
                <td>{s.paintMs.toFixed(1)}</td>
                <td>{s.readyMs?.toFixed(1) ?? '—'}</td>
                <td>{s.commitMs.toFixed(1)}</td>
                <td>{s.mounts}</td>
                <td>{s.effects}</td>
                <td>{s.domNodes}</td>
                <td>{s.mounts ? 'miss' : 'hit'}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </aside>
  )
}
