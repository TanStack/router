import { useState } from 'react'
import { ClientOnly, createFileRoute } from '@tanstack/react-router'
import { any, idle, media } from '@tanstack/react-router/triggers'
import { Hydrate } from '@tanstack/react-start'
import { interaction, onTrigger } from '@tanstack/react-start/hydration'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  const [revision, setRevision] = useState(0)

  return (
    <main>
      <ClientOnly>
        <button
          data-testid="route-hydrated"
          onClick={() => setRevision((value) => value + 1)}
        >
          Rerender {revision}
        </button>
      </ClientOnly>
      <Hydrate
        prefetch={idle()}
        when={onTrigger(
          any(media('(max-width: 600px)'), interaction({ events: 'click' })),
        )}
      >
        <Counter />
      </Hydrate>
    </main>
  )
}

function Counter() {
  const [count, setCount] = useState(0)
  const [trusted, setTrusted] = useState<boolean>()

  return (
    <button
      data-testid="split-counter"
      data-trusted={trusted}
      onClick={(event) => {
        setTrusted(event.isTrusted)
        setCount((value) => value + 1)
      }}
    >
      {count}
      <ClientOnly>
        <span data-testid="counter-hydrated" />
      </ClientOnly>
    </button>
  )
}
