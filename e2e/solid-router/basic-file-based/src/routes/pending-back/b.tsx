import { createFileRoute } from '@tanstack/solid-router'
import { createMemo } from 'solid-js'

export const Route = createFileRoute('/pending-back/b')({
  component: PendingBackB,
  ssr: false,
})

function PendingBackB() {
  const control = window.pendingBackControl
  if (!control) {
    throw new Error('Initialize pending-back control before navigating to B')
  }
  control.markStarted()
  const data = createMemo(() => control.data)

  return <h1 data-testid="pending-back-b">{data()}</h1>
}
