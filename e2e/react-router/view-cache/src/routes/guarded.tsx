import * as React from 'react'
import { createFileRoute, useBlocker } from '@tanstack/react-router'
import { useTrack } from '../telemetry'

export const Route = createFileRoute('/guarded')({
  component: Guarded,
})

function Guarded() {
  const mountNo = useTrack('guarded')
  const [text, setText] = React.useState('')
  const blocker = useBlocker({
    shouldBlockFn: () => text !== '',
    withResolver: true,
  })
  return (
    <section data-testid="guarded">
      <h1>Guarded form (mount #{mountNo})</h1>
      <input
        aria-label="Unsaved text"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {blocker.status === 'blocked' && (
        <div role="alertdialog" aria-label="Unsaved changes">
          <p>Leave for {blocker.next.pathname}?</p>
          <button onClick={blocker.proceed}>Leave</button>
          <button onClick={blocker.reset}>Stay</button>
        </div>
      )}
    </section>
  )
}
