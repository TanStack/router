import * as React from 'react'
import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { Hydrate } from '@tanstack/react-start'
import { interaction, load, visible } from '@tanstack/react-start/hydration'

export const Route = createFileRoute('/interaction')({
  component: InteractionPage,
})

function Toolbar(props: { id: string }) {
  const [hydrated, setHydrated] = React.useState(false)
  const [clicked, setClicked] = React.useState<Array<string>>([])

  React.useEffect(() => {
    setHydrated(true)
  }, [])

  return (
    <div data-testid={props.id} data-hydrated={hydrated}>
      <button onClick={() => setClicked((prev) => [...prev, 'delete'])}>
        Delete
      </button>
      <button onClick={() => setClicked((prev) => [...prev, 'cancel'])}>
        Cancel
      </button>
      <input aria-label="Name" />
      <a href={`#${props.id}`}>Link</a>
      <output>{clicked.join(', ')}</output>
    </div>
  )
}

function InteractionPage() {
  const [clicks, setClicks] = React.useState(0)

  return (
    <div onClick={() => setClicks((prev) => prev + 1)}>
      <ClientOnly>
        <span data-testid="interaction-hydrated" hidden />
      </ClientOnly>
      <p data-testid="page-clicks">{clicks}</p>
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
      <Hydrate when={() => load()}>
        <Toolbar id="function-load" />
      </Hydrate>
      <Hydrate when={() => visible()}>
        <Toolbar id="function-visible" />
      </Hydrate>
    </div>
  )
}
