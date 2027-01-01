import { Suspense, createResource } from 'solid-js'
import { isServer } from 'solid-js/web'
import { createFileRoute } from '@tanstack/solid-router'
import { Hydrate } from '@tanstack/solid-start'
import { visible } from '@tanstack/solid-start/hydration'
import NestedComment from '../shared/NestedComment'

export const Route = createFileRoute('/nested-suspense')({
  component: NestedSuspensePage,
})

function NestedSuspensePage() {
  return (
    <Hydrate when={visible()}>
      <Suspense fallback={<p>Pending</p>}>
        <PendingOnClient />
        <NestedComment text="Missing" />
      </Suspense>
      <NestedComment text="Present" />
      <Hydrate when={visible()}>
        <PendingOnClient />
      </Hydrate>
    </Hydrate>
  )
}

function PendingOnClient() {
  const [text] = createResource(() =>
    isServer ? 'Loaded' : new Promise<string>(() => {}),
  )
  return <p>{text()}</p>
}
