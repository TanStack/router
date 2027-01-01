import { ClientOnly, createFileRoute } from '@tanstack/vue-router'

import { ScrollBlock } from '../-components/scroll-block'

export const Route = createFileRoute('/(tests)/normal-page')({
  component: Component,
})

function Component() {
  return (
    <div class="p-2">
      <h3>normal-page</h3>
      <ClientOnly>
        <span data-testid="normal-page-hydrated" hidden />
      </ClientOnly>
      <hr />
      <ScrollBlock />
    </div>
  )
}
