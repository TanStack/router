import { useState } from 'react'

/** Local component state that survives only if the view is kept alive. */
export function Counter({ testId }: { testId: string }) {
  const [value, setValue] = useState(0)
  return (
    <button data-testid={testId} onClick={() => setValue((v) => v + 1)}>
      count: {value}
    </button>
  )
}

/** Deterministic, intentionally expensive cell for render-cost benchmarks. */
function Cell({ i }: { i: number }) {
  let hash = i
  for (let k = 0; k < 400; k++) {
    hash = (hash * 31 + k) | 0
  }
  return <span className="cell">{hash & 0xff}</span>
}

export function HeavyGrid({
  nodes,
  testId,
}: {
  nodes: number
  testId: string
}) {
  return (
    <div className="grid" data-testid={testId} data-nodes={nodes}>
      {Array.from({ length: nodes }, (_, i) => (
        <Cell key={i} i={i} />
      ))}
    </div>
  )
}
