import { ClientOnly, createFileRoute } from '@tanstack/solid-router'
import { Hydrate } from '@tanstack/solid-start'
import { visible } from '@tanstack/solid-start/hydration'
import { Comments } from '../shared/Comments'

export const Route = createFileRoute('/nested')({
  component: NestedPage,
})

function NestedPage() {
  return (
    <div>
      <ClientOnly>
        <span data-testid="nested-hydrated" hidden />
      </ClientOnly>
      <Hydrate when={visible()}>
        <Comments />
      </Hydrate>
    </div>
  )
}
