import { createSignal, onMount } from 'solid-js'
import { ClientOnly, createFileRoute } from '@tanstack/solid-router'
import { Hydrate } from '@tanstack/solid-start'
import { interaction } from '@tanstack/solid-start/hydration'

export const Route = createFileRoute('/interaction')({
  component: InteractionPage,
})

function Toolbar(props: { id: string }) {
  const [hydrated, setHydrated] = createSignal(false)
  const [clicked, setClicked] = createSignal<Array<string>>([])

  onMount(() => setHydrated(true))

  return (
    <div data-testid={props.id} data-hydrated={hydrated()}>
      <button onClick={() => setClicked((prev) => [...prev, 'delete'])}>
        Delete
      </button>
      <button onClick={() => setClicked((prev) => [...prev, 'cancel'])}>
        Cancel
      </button>
      <input aria-label="Name" />
      <output>{clicked().join(', ')}</output>
    </div>
  )
}

function InteractionPage() {
  const [clicks, setClicks] = createSignal(0)

  return (
    <div onClick={() => setClicks((prev) => prev + 1)}>
      <ClientOnly>
        <span data-testid="interaction-hydrated" hidden />
      </ClientOnly>
      <p data-testid="page-clicks">{clicks()}</p>
      <Hydrate when={interaction()}>
        <Toolbar id="default" />
      </Hydrate>
      <Hydrate when={interaction({ events: 'click' })}>
        <Toolbar id="click-only" />
      </Hydrate>
      <Hydrate when={() => interaction()}>
        <Toolbar id="function" />
      </Hydrate>
      <Hydrate when={interaction()}>
        <section>
          <Hydrate when={interaction()}>
            <Toolbar id="nested" />
          </Hydrate>
        </section>
      </Hydrate>
    </div>
  )
}
